import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  type OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { DefaultEventsMap, Namespace, Socket } from 'socket.io';
import { AuthService } from '../../auth/auth.service';
import {
  LIVE_MAX_SOCKETS_PER_USER,
  LIVE_NAMESPACE,
} from '../../common/constants';
import { describeError } from '../../common/errors/describe-error';
import type { LiveEvent, LiveSocketData } from './live-events';
import { pickSocketToken } from './socket-token';

type LiveSocket = Socket<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  LiveSocketData
>;
type LiveNamespace = Namespace<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  LiveSocketData
>;

export const ERR_UNAUTHORIZED = 'UNAUTHORIZED';
export const ERR_TOO_MANY_CONNECTIONS = 'TOO_MANY_CONNECTIONS';

type EndReason = 'RENEW' | 'ENDED';

function roomOf(userId: string): string {
  return `user:${userId}`;
}

/**
 * Live notices (plan 28c, 4.4 and 5.2). A socket belongs to one person in one
 * company, both taken from the verified token. It only ever receives its own
 * person's events and never sends any (there are no message handlers). The
 * session is checked again before every emit. No Prisma calls here, and no
 * token, cookie or notice text in any log.
 */
@WebSocketGateway({ namespace: LIVE_NAMESPACE })
@Injectable()
export class NotificationsGateway implements OnGatewayInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsGateway.name);
  @WebSocketServer() private namespace!: LiveNamespace;
  private readonly sockets = new Map<string, LiveSocket>();
  private readonly timers = new Map<string, NodeJS.Timeout>();
  /** Handshakes that passed the cap check but have not connected yet. */
  private readonly pending = new Map<string, number>();
  private readonly releases = new Map<string, string>();

  constructor(private readonly auth: AuthService) {}

  afterInit(namespace: LiveNamespace): void {
    this.namespace = namespace;
    namespace.use((socket, next) => {
      void this.authenticate(socket, next);
    });
    namespace.on('connection', (socket) => this.onConnection(socket));
  }

  onModuleDestroy(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  /** True when this person has an open socket in this company. */
  hasSockets(userId: string, companyId: string): boolean {
    return this.socketsOf(userId, companyId).length > 0;
  }

  /** True when anyone is connected (the feed runs only then, plan 28c, 5.3). */
  hasConnections(): boolean {
    return this.sockets.size > 0;
  }

  /** The session ids of every open socket, for the sweep. */
  sessionIds(): string[] {
    return [
      ...new Set([...this.sockets.values()].map((s) => s.data.sessionId)),
    ];
  }

  /** Tells every socket on this session to renew or end, then closes it. */
  endSession(sessionId: string, reason: EndReason): void {
    for (const socket of [...this.sockets.values()]) {
      if (socket.data.sessionId === sessionId) this.end(socket, reason);
    }
  }

  /**
   * Sends events to this person's live sockets inside this company. The
   * sessions are checked again first (one query); a socket whose session is
   * gone is ended instead of receiving anything. Returns how many sockets
   * received them.
   */
  async emitToUser(
    userId: string,
    companyId: string,
    events: readonly LiveEvent[],
  ): Promise<number> {
    const targets = this.socketsOf(userId, companyId);
    if (targets.length === 0 || events.length === 0) return 0;
    const live = await this.auth.liveSessions([
      ...new Set(targets.map((socket) => socket.data.sessionId)),
    ]);
    let delivered = 0;
    for (const socket of targets) {
      const session = live.get(socket.data.sessionId);
      if (
        session === undefined ||
        !session.live ||
        session.userId !== userId ||
        session.companyId !== companyId
      ) {
        this.end(socket, session?.rotated === true ? 'RENEW' : 'ENDED');
        continue;
      }
      for (const { event, payload } of events) socket.emit(event, payload);
      delivered += 1;
    }
    return delivered;
  }

  private socketsOf(userId: string, companyId: string): LiveSocket[] {
    return [...this.sockets.values()].filter(
      (socket) =>
        socket.data.userId === userId && socket.data.companyId === companyId,
    );
  }

  private async authenticate(
    socket: LiveSocket,
    next: (error?: Error) => void,
  ): Promise<void> {
    try {
      const cookies = (socket.request as { cookies?: unknown }).cookies;
      const token = pickSocketToken(cookies, socket.handshake.auth);
      if (token === null) {
        next(new Error(ERR_UNAUTHORIZED));
        return;
      }
      const verified = await this.auth.authenticateAccessToken(token);
      const { user } = verified;
      const open =
        this.socketsOf(user.id, user.companyId).length +
        (this.pending.get(user.id) ?? 0);
      if (open >= LIVE_MAX_SOCKETS_PER_USER) {
        next(new Error(ERR_TOO_MANY_CONNECTIONS));
        return;
      }
      // Counted from here until it connects or drops, so concurrent
      // handshakes cannot all pass the check.
      this.pending.set(user.id, (this.pending.get(user.id) ?? 0) + 1);
      this.releases.set(socket.id, user.id);
      socket.once('disconnect', () => this.release(socket.id));
      socket.data = {
        userId: user.id,
        companyId: user.companyId,
        sessionId: verified.sessionId,
        expiresAt: verified.expiresAt.getTime(),
      };
      next();
    } catch (error) {
      // Never the error text: it can come from the token library.
      if (!(error instanceof Error) || error.name !== 'UnauthorizedException') {
        this.logger.error(
          `[notifications:live] handshake ${describeError(error)}`,
        );
      }
      next(new Error(ERR_UNAUTHORIZED));
    }
  }

  /** Stops counting a handshake (connected or dropped). Safe to call twice. */
  private release(socketId: string): void {
    const userId = this.releases.get(socketId);
    if (userId === undefined) return;
    this.releases.delete(socketId);
    const left = (this.pending.get(userId) ?? 0) - 1;
    if (left > 0) this.pending.set(userId, left);
    else this.pending.delete(userId);
  }

  private onConnection(socket: LiveSocket): void {
    this.release(socket.id);
    void socket.join(roomOf(socket.data.userId));
    this.sockets.set(socket.id, socket);
    const wait = Math.max(0, socket.data.expiresAt - Date.now());
    const timer = setTimeout(() => this.end(socket, 'RENEW'), wait);
    timer.unref();
    this.timers.set(socket.id, timer);
    socket.on('disconnect', () => {
      this.sockets.delete(socket.id);
      const pending = this.timers.get(socket.id);
      if (pending !== undefined) clearTimeout(pending);
      this.timers.delete(socket.id);
    });
    this.logger.log(
      `[notifications:live] connected user=${socket.data.userId}`,
    );
  }

  private end(socket: LiveSocket, reason: EndReason): void {
    try {
      socket.emit('session:ended', { reason });
      socket.disconnect(true);
    } catch (error) {
      this.logger.error(`[notifications:live] end ${describeError(error)}`);
    }
    this.logger.log(
      `[notifications:live] ended user=${socket.data.userId} reason=${reason}`,
    );
  }
}
