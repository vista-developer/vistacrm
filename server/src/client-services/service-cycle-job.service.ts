import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  SERVICE_JOB_BATCH,
  SERVICE_JOB_FIRST_RUN_MS,
  SERVICE_JOB_INTERVAL_MS,
} from '../common/constants';
import { describeSafeError } from '../common/errors/describe-error';
import {
  ClientServicesService,
  type DueClientService,
} from './client-services.service';

/** Tests and one-off scripts never start the timer. */
function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/**
 * The hourly timer that makes service work (plan 24, 5.5), a plain `unref`'d
 * timer in the pattern of `BillingJobService`: first run after 45 seconds (so
 * it does not start with billing's), then every hour, one run at a time,
 * stopped on shutdown. Each run takes at most one batch of client services and
 * calls `generateFor` on each; that only inserts, so a second run or a second
 * server makes nothing twice. The cursor moves on past a batch so a service that
 * never fits cannot starve the ones after it. Logs carry counts and ids only.
 */
@Injectable()
export class ServiceCycleJobService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ServiceCycleJobService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private running = false;
  private cursor: DueClientService | null = null;

  constructor(private readonly clientServices: ClientServicesService) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(() => void this.tick(), SERVICE_JOB_INTERVAL_MS);
      this.every.unref();
    }, SERVICE_JOB_FIRST_RUN_MS);
    this.first.unref();
  }

  onModuleDestroy(): void {
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
  }

  /** One run; never throws. Returns how many pieces of work were made. */
  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let made = 0;
    try {
      const due = await this.clientServices.dueServices(this.cursor);
      for (const item of due) {
        made += await this.clientServices.generateFor(item.id);
      }
      const last = due[due.length - 1];
      this.cursor =
        due.length >= SERVICE_JOB_BATCH && last !== undefined ? last : null;
      if (due.length > 0) {
        this.logger.log(
          `[client-services:job] looked=${due.length} created=${made}`,
        );
      }
    } catch (error) {
      this.logger.error(`[client-services:job] ${describeSafeError(error)}`);
    } finally {
      this.running = false;
    }
    return made;
  }
}
