import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as webpush from 'web-push';
import {
  PUSH_MAX_AGE_MS,
  PUSH_TIMEOUT_MS,
  PUSH_TTL_SECONDS,
} from '../../common/constants';
import { describeError } from '../../common/errors/describe-error';
import type { AuthUser } from '../../common/types/auth-user';
import { UsersService } from '../../users/users.service';
import { NotificationsService } from '../notifications.service';
import {
  NotificationPreferencesService,
  preferenceKey,
} from '../notification-preferences.service';
import type {
  FeedRow,
  PushMessage,
  PushTestResult,
} from '../notifications.types';
import { MSG_PUSH_OFF, PushDevicesService } from './push-devices.service';
import { isAllowedPushEndpoint } from './push-endpoint';
import { buildPushMessage, PUSH_BODY } from './push-message';
import { PUSH_CONFIG, type PushConfigValue } from './push.constants';

export const MSG_NO_DEVICES = 'Turn on push on this device first';

type Device = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

type Outcome = 'SENT' | 'REMOVED' | 'FAILED';

/** Sends in flight at once in the background push step. */
const PUSH_CONCURRENCY = 5;
/** Batches waiting for the push step; later batches are dropped past this. */
const PUSH_QUEUE_MAX = 200;
const SUCCESS_MIN = 200;
const SUCCESS_MAX = 299;
const GONE_STATUSES = [404, 410, 401, 403];

function statusOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const code = (error as { statusCode?: unknown }).statusCode;
  return typeof code === 'number' ? code : null;
}

/**
 * Sends Web Push (plan 28c, 5.5 and 5.6). The only file that imports
 * `web-push`. Every send is in try/catch and one failure never stops another.
 * Logs carry the device id, the notification id and the HTTP status only:
 * never the endpoint (a capability URL), the keys, the title or the link.
 */
@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger(PushService.name);
  private readonly queue: { rows: readonly FeedRow[]; dbNow: Date }[] = [];
  private draining: Promise<void> | null = null;

  constructor(
    @Inject(PUSH_CONFIG) private readonly config: PushConfigValue,
    private readonly devices: PushDevicesService,
    private readonly preferences: NotificationPreferencesService,
    private readonly notifications: NotificationsService,
    private readonly users: UsersService,
  ) {}

  onModuleInit(): void {
    if (this.config === null) this.logger.log('[notifications:push] off');
  }

  get enabled(): boolean {
    return this.config !== null;
  }

  /**
   * Hands rows to the push step and returns at once, so a slow push service
   * never delays the feed. One drain loop at a time; rows are still claimed
   * with `pushStartedAt` before any send.
   */
  enqueue(rows: readonly FeedRow[], dbNow: Date): void {
    if (this.config === null || rows.length === 0) return;
    if (this.queue.length >= PUSH_QUEUE_MAX) {
      this.logger.warn('[notifications:push] queue full, batch dropped');
      return;
    }
    this.queue.push({ rows, dbNow });
    if (this.draining === null) {
      this.draining = this.drain().finally(() => {
        this.draining = null;
      });
    }
  }

  private async drain(): Promise<void> {
    for (;;) {
      const batch = this.queue.shift();
      if (batch === undefined) return;
      try {
        await this.deliver(batch.rows, batch.dbNow);
      } catch (error) {
        this.logger.error(`[notifications:push] drain ${describeError(error)}`);
      }
    }
  }

  /**
   * The push step (plan 28c, 5.5) for rows it has not seen before, with
   * bounded concurrency.
   * `dbNow` is the database clock. At most once per notice: the claim.
   */
  async deliver(rows: readonly FeedRow[], dbNow: Date): Promise<void> {
    if (this.config === null || rows.length === 0) return;
    const candidates = rows.filter(
      (row) =>
        buildPushMessage(row) !== null &&
        dbNow.getTime() - row.createdAt.getTime() <= PUSH_MAX_AGE_MS,
    );
    if (candidates.length === 0) return;
    const userIds = [...new Set(candidates.map((row) => row.userId))];
    let devices: Awaited<ReturnType<PushDevicesService['currentDevices']>>;
    let disabled: Set<string>;
    try {
      [devices, disabled] = await Promise.all([
        this.devices.currentDevices(userIds),
        this.preferences.pushDisabled(userIds),
      ]);
    } catch (error) {
      this.logger.error(`[notifications:push] load ${describeError(error)}`);
      return;
    }
    const active = new Map<string, boolean>();
    const work = async (row: FeedRow): Promise<void> => {
      try {
        const list = devices
          .get(row.userId)
          ?.filter((device) => device.companyId === row.companyId);
        if (list === undefined || list.length === 0) return;
        if (disabled.has(preferenceKey(row.userId, row.kind))) return;
        let isActive = active.get(row.userId);
        if (isActive === undefined) {
          const recipient = await this.users.recipientFor(
            row.companyId,
            row.userId,
          );
          isActive = recipient?.isActive === true;
          active.set(row.userId, isActive);
        }
        if (!isActive) return;
        if (!(await this.notifications.claimPush(row.id))) return;
        const message = buildPushMessage(row);
        if (message === null) return;
        await this.sendToAll(list, message);
      } catch (error) {
        this.logger.error(
          `[notifications:push] notice=${row.id} ${describeError(error)}`,
        );
      }
    };
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < candidates.length) {
        const row = candidates[next];
        next += 1;
        if (row !== undefined) await work(row);
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(PUSH_CONCURRENCY, candidates.length) },
        () => worker(),
      ),
    );
  }

  /** `POST /notifications/push/test`: no `Notification` row is written. */
  async test(user: AuthUser): Promise<PushTestResult> {
    if (this.config === null) throw new ConflictException(MSG_PUSH_OFF);
    const devices = (await this.devices.currentDevices([user.id])).get(user.id);
    const mine = devices?.filter(
      (device) => device.companyId === user.companyId,
    );
    if (mine === undefined || mine.length === 0) {
      throw new ConflictException(MSG_NO_DEVICES);
    }
    const message: PushMessage = {
      v: 1,
      id: randomUUID(),
      kind: 'FOLLOW_UP_DUE',
      title: 'Test notification',
      body: PUSH_BODY,
      link: null,
    };
    return this.sendToAll(mine, message);
  }

  private async sendToAll(
    devices: readonly Device[],
    message: PushMessage,
  ): Promise<PushTestResult> {
    const outcomes = await Promise.all(
      devices.map((device) => this.sendOne(device, message)),
    );
    return {
      sent: outcomes.filter((outcome) => outcome === 'SENT').length,
      removed: outcomes.filter((outcome) => outcome === 'REMOVED').length,
      failed: outcomes.filter((outcome) => outcome === 'FAILED').length,
    };
  }

  private async sendOne(
    device: Device,
    message: PushMessage,
  ): Promise<Outcome> {
    const config = this.config;
    if (config === null) return 'FAILED';
    // The allowlist is checked at save and again here. Log the id only.
    if (!isAllowedPushEndpoint(device.endpoint)) {
      this.logger.warn(
        `[notifications:push] device=${device.id} endpoint not allowed, skipped`,
      );
      return 'FAILED';
    }
    try {
      const response = await webpush.sendNotification(
        {
          endpoint: device.endpoint,
          keys: { p256dh: device.p256dh, auth: device.auth },
        },
        JSON.stringify(message),
        {
          vapidDetails: {
            subject: config.subject,
            publicKey: config.publicKey,
            privateKey: config.privateKey,
          },
          TTL: PUSH_TTL_SECONDS,
          urgency: 'normal',
          timeout: PUSH_TIMEOUT_MS,
        },
      );
      if (
        response.statusCode >= SUCCESS_MIN &&
        response.statusCode <= SUCCESS_MAX
      ) {
        await this.devices.markSuccess(device.id);
        return 'SENT';
      }
      return await this.fail(device, message, response.statusCode);
    } catch (error) {
      return this.fail(device, message, statusOf(error));
    }
  }

  private async fail(
    device: Device,
    message: PushMessage,
    status: number | null,
  ): Promise<Outcome> {
    try {
      if (status !== null && GONE_STATUSES.includes(status)) {
        await this.devices.removeById(device.id);
        this.logger.log(
          `[notifications:push] device=${device.id} notice=${message.id} status=${status} removed`,
        );
        return 'REMOVED';
      }
      if (status === 400 || status === 413) {
        this.logger.warn(
          `[notifications:push] device=${device.id} notice=${message.id} status=${status}`,
        );
        return 'FAILED';
      }
      const removed = await this.devices.markFailure(device.id);
      this.logger.warn(
        `[notifications:push] device=${device.id} notice=${message.id} status=${status ?? 'network'}${removed ? ' removed' : ''}`,
      );
      return removed ? 'REMOVED' : 'FAILED';
    } catch (error) {
      this.logger.error(
        `[notifications:push] device=${device.id} ${describeError(error)}`,
      );
      return 'FAILED';
    }
  }
}
