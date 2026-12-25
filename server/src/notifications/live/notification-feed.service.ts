import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  NOTIFICATION_FEED_BATCH,
  NOTIFICATION_FEED_FIRST_RUN_MS,
  NOTIFICATION_FEED_OVERLAP_MS,
  NOTIFICATION_FEED_POLL_MS,
} from '../../common/constants';
import { describeError } from '../../common/errors/describe-error';
import { NotificationsService } from '../notifications.service';
import type { FeedRow } from '../notifications.types';
import { PushService } from '../push/push.service';
import { NotificationsGateway } from './notifications.gateway';

/** Forward pages read in one run, so one run always ends. */
const MAX_PAGES_PER_RUN = 10;
/** Overlap pages read in one run. */
const MAX_SWEEP_PAGES_PER_RUN = 4;

/** `id` is null only for the first-run position (time only, no row yet). */
type Position = { createdAt: Date; id: string | null };

function isAfter(
  row: { createdAt: Date; id: string },
  high: Position,
): boolean {
  const diff = row.createdAt.getTime() - high.createdAt.getTime();
  return diff > 0 || (diff === 0 && (high.id === null || row.id > high.id));
}
/** How long shutdown waits for a run in progress. */
const SHUTDOWN_WAIT_MS = 5_000;

function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/**
 * The live feed (plan 28c, 5.3): a database-polled timer like the reminder
 * dispatcher. It reads committed `Notification` rows only, so a rolled-back
 * notice is never emitted or pushed. The window reaches back
 * `NOTIFICATION_FEED_OVERLAP_MS` (longer than any transaction may run) and the
 * ids already handled are remembered, so a row from a long transaction is sent
 * once, after it commits. One run at a time, never started in tests. Logs
 * carry counts and ids only.
 */
@Injectable()
export class NotificationFeedService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationFeedService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private current: Promise<void> | null = null;
  private stopping = false;
  /** Last handled (createdAt, id); null until the first run after a quiet time. */
  private high: Position | null = null;
  /** Where the overlap sweep stopped; null starts at the window start. */
  private sweep: Position | null = null;
  private readonly seen = new Map<string, number>();

  constructor(
    private readonly notifications: NotificationsService,
    private readonly gateway: NotificationsGateway,
    private readonly push: PushService,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(
        () => void this.tick(),
        NOTIFICATION_FEED_POLL_MS,
      );
      this.every.unref();
    }, NOTIFICATION_FEED_FIRST_RUN_MS);
    this.first.unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
    const running = this.current;
    if (running === null) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      running,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, SHUTDOWN_WAIT_MS);
      }),
    ]);
    if (timer !== undefined) clearTimeout(timer);
  }

  /** One run, or nothing when one is in progress. Exposed for tests. */
  tick(): Promise<void> {
    if (this.stopping || this.current !== null) return Promise.resolve();
    const run = this.run().finally(() => {
      this.current = null;
    });
    this.current = run;
    return run;
  }

  private async run(): Promise<void> {
    try {
      if (!this.gateway.hasConnections() && !this.push.enabled) {
        // Nothing to do: start fresh when someone connects, so notices
        // written in the meantime are not sent late.
        this.high = null;
        this.sweep = null;
        this.seen.clear();
        return;
      }
      const dbNow = await this.notifications.dbNow();
      if (this.high === null) {
        // The first run only learns what already exists: nothing older than
        // the start of this server is sent (plan 28c, 5.3.1).
        this.high = { createdAt: dbNow, id: null };
        await this.sweepWindow(dbNow, false);
        return;
      }
      await this.readForward(dbNow);
      await this.sweepWindow(dbNow, true);
      if (this.high !== null) this.prune(this.high.createdAt);
    } catch (error) {
      this.logger.error(`[notifications:feed] ${describeError(error)}`);
    }
  }

  /**
   * (a) Everything after the last handled `(createdAt, id)`, with no overlap.
   * The keyset moves to the last row read, so a busy run never blocks
   * progress; a run that hits its page cap carries on next time.
   */
  private async readForward(dbNow: Date): Promise<void> {
    for (let page = 0; page < MAX_PAGES_PER_RUN; page += 1) {
      const high = this.high;
      if (high === null) return;
      const rows = await this.notifications.feedSince(
        high.createdAt,
        NOTIFICATION_FEED_BATCH,
        high,
      );
      const last = rows[rows.length - 1];
      if (last === undefined) return;
      this.high = { createdAt: last.createdAt, id: last.id };
      await this.take(rows, dbNow, true);
      if (rows.length < NOTIFICATION_FEED_BATCH) return;
    }
  }

  /**
   * (b) A bounded read of the overlap window for rows that committed late.
   * The position moves on each run and starts over once it reaches the
   * keyset, so a window of any size is covered. Seen ids are skipped.
   */
  private async sweepWindow(dbNow: Date, send: boolean): Promise<void> {
    const high = this.high;
    if (high === null) return;
    const start = new Date(
      high.createdAt.getTime() - NOTIFICATION_FEED_OVERLAP_MS,
    );
    for (let page = 0; page < MAX_SWEEP_PAGES_PER_RUN; page += 1) {
      const position = this.sweep ?? undefined;
      const rows = await this.notifications.feedSince(
        position?.createdAt ?? start,
        NOTIFICATION_FEED_BATCH,
        position,
      );
      const inside = rows.filter((row) => !isAfter(row, high));
      const last = inside[inside.length - 1];
      if (last !== undefined) {
        this.sweep = { createdAt: last.createdAt, id: last.id };
      }
      await this.take(inside, dbNow, send);
      if (
        inside.length < rows.length ||
        rows.length < NOTIFICATION_FEED_BATCH
      ) {
        this.sweep = null;
        return;
      }
    }
  }

  /** Marks rows seen and sends the ones not seen before. */
  private async take(
    rows: readonly FeedRow[],
    dbNow: Date,
    send: boolean,
  ): Promise<void> {
    const fresh = rows.filter((row) => !this.seen.has(row.id));
    for (const row of rows) this.seen.set(row.id, row.createdAt.getTime());
    if (send && fresh.length > 0) await this.handle(fresh, dbNow);
  }

  private async handle(rows: readonly FeedRow[], dbNow: Date): Promise<void> {
    const byUser = new Map<string, FeedRow[]>();
    for (const row of rows) {
      const key = `${row.companyId}|${row.userId}`;
      byUser.set(key, [...(byUser.get(key) ?? []), row]);
    }
    for (const group of byUser.values()) {
      const [head] = group;
      if (head === undefined) continue;
      try {
        if (this.gateway.hasSockets(head.userId, head.companyId)) {
          const items = await this.notifications.itemsOf(
            head.companyId,
            head.userId,
            group.map((row) => row.id),
          );
          const unreadCount = await this.notifications.unreadTotal(
            head.companyId,
            head.userId,
          );
          await this.gateway.emitToUser(
            head.userId,
            head.companyId,
            items.map((item) => ({
              event: 'notification:new' as const,
              payload: { item, unreadCount },
            })),
          );
        }
      } catch (error) {
        this.logger.error(
          `[notifications:feed] emit user=${head.userId} ${describeError(error)}`,
        );
      }
    }
    try {
      // Not awaited: a slow push service never delays the next feed run.
      this.push.enqueue(rows, dbNow);
    } catch (error) {
      this.logger.error(`[notifications:feed] push ${describeError(error)}`);
    }
  }

  /** Forgets ids the window no longer returns (older than its start). */
  private prune(newest: Date): void {
    const start = newest.getTime() - NOTIFICATION_FEED_OVERLAP_MS;
    for (const [id, createdAt] of this.seen) {
      if (createdAt <= start) this.seen.delete(id);
    }
  }
}
