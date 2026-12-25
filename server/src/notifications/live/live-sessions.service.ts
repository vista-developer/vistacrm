import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { AuthService } from '../../auth/auth.service';
import { LIVE_SESSION_SWEEP_MS } from '../../common/constants';
import { describeError } from '../../common/errors/describe-error';
import { NotificationsGateway } from './notifications.gateway';

function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/**
 * The session sweep (plan 28c, 5.2.3): every 15 seconds one batched read for
 * every connected session. A socket whose session is revoked, expired or whose
 * person is no longer active is told and closed. A rotated session (a token
 * refresh) is told to renew rather than to end. Never started in tests.
 */
@Injectable()
export class LiveSessionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LiveSessionsService.name);
  private every: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly auth: AuthService,
    private readonly gateway: NotificationsGateway,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.every = setInterval(() => void this.sweep(), LIVE_SESSION_SWEEP_MS);
    this.every.unref();
  }

  onModuleDestroy(): void {
    if (this.every !== null) clearInterval(this.every);
    this.every = null;
  }

  async sweep(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const ids = this.gateway.sessionIds();
      if (ids.length === 0) return;
      const live = await this.auth.liveSessions(ids);
      for (const id of ids) {
        const session = live.get(id);
        if (session?.live === true) continue;
        this.gateway.endSession(
          id,
          session?.rotated === true ? 'RENEW' : 'ENDED',
        );
      }
    } catch (error) {
      this.logger.error(`[notifications:sweep] ${describeError(error)}`);
    } finally {
      this.running = false;
    }
  }
}
