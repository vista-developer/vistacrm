import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  PUSH_CLEANUP_FIRST_RUN_MS,
  PUSH_CLEANUP_INTERVAL_MS,
  PUSH_MAX_CONSECUTIVE_FAILURES,
  PUSH_MAX_DEVICES_PER_USER,
} from '../../common/constants';
import { hasCode } from '../../common/db-helpers';
import { describeError } from '../../common/errors/describe-error';
import { fieldError } from '../../common/errors/field-error';
import type { AuthUser } from '../../common/types/auth-user';
import { PrismaService } from '../../prisma/prisma.service';
import type { SavePushDeviceDto } from '../dto/save-push-device.dto';
import type { PushConfig, PushDevice } from '../notifications.types';
import { PUSH_CONFIG, type PushConfigValue } from './push.constants';
import {
  endpointHash,
  isValidP256dh,
  isValidPushAuth,
  vapidKeyId,
} from './push-endpoint';

export const MSG_PUSH_OFF = 'Push notifications are not set up on this server';
export const MSG_DEVICE_LIMIT = `Push is on for ${PUSH_MAX_DEVICES_PER_USER} devices. Remove one first.`;
export const MSG_DEVICE_NOT_FOUND = 'Device not found';
const MSG_LOAD_FAILED = 'Failed to load push devices';
const MSG_SAVE_FAILED = 'Failed to save the push device';

const DEVICE_SELECT = {
  id: true,
  label: true,
  endpointHash: true,
  createdAt: true,
  lastSuccessAt: true,
  failureCount: true,
} as const;

type DeviceRow = {
  id: string;
  label: string | null;
  endpointHash: string;
  createdAt: Date;
  lastSuccessAt: Date | null;
  failureCount: number;
};

function toDevice(row: DeviceRow): PushDevice {
  return {
    id: row.id,
    label: row.label,
    endpointHash: row.endpointHash,
    createdAt: row.createdAt.toISOString(),
    lastSuccessAt: row.lastSuccessAt?.toISOString() ?? null,
    failing: row.failureCount > 0,
  };
}

function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/**
 * Push devices (plan 28c, 5.6): the caller's own routes and the cleanup timer.
 * `userId` and `companyId` come from the signed-in person. The endpoint is a
 * capability URL: never returned, never logged.
 */
@Injectable()
export class PushDevicesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PushDevicesService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_CONFIG) private readonly config: PushConfigValue,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.cleanup();
      this.every = setInterval(
        () => void this.cleanup(),
        PUSH_CLEANUP_INTERVAL_MS,
      );
      this.every.unref();
    }, PUSH_CLEANUP_FIRST_RUN_MS);
    this.first.unref();
  }

  onModuleDestroy(): void {
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
  }

  pushConfig(): PushConfig {
    return this.config === null
      ? { enabled: false, publicKey: null }
      : { enabled: true, publicKey: this.config.publicKey };
  }

  /** The key id of the current VAPID key; null when push is off. */
  currentKeyId(): string | null {
    return this.config === null ? null : vapidKeyId(this.config.publicKey);
  }

  async list(
    user: AuthUser,
  ): Promise<{ items: PushDevice[]; total: number; page: 1; limit: 10 }> {
    try {
      const rows = await this.prisma.pushSubscription.findMany({
        where: { userId: user.id, companyId: user.companyId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: PUSH_MAX_DEVICES_PER_USER,
        select: DEVICE_SELECT,
      });
      return {
        items: rows.map(toDevice),
        total: rows.length,
        page: 1,
        limit: 10,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Adds this browser, or moves it to the caller when the endpoint is already
   * known (a shared browser must not keep the previous person's notices).
   */
  async save(
    user: AuthUser,
    dto: SavePushDeviceDto,
  ): Promise<{ device: PushDevice; created: boolean }> {
    const keyId = this.currentKeyId();
    if (this.config === null || keyId === null) {
      throw new ConflictException(MSG_PUSH_OFF);
    }
    if (!isValidP256dh(dto.keys.p256dh)) {
      throw fieldError('keys.p256dh', 'Invalid push key');
    }
    if (!isValidPushAuth(dto.keys.auth)) {
      throw fieldError('keys.auth', 'Invalid push key');
    }
    const hash = endpointHash(dto.endpoint);
    const data = {
      userId: user.id,
      companyId: user.companyId,
      endpoint: dto.endpoint,
      p256dh: dto.keys.p256dh,
      auth: dto.keys.auth,
      vapidKeyId: keyId,
      label: dto.label ?? null,
      failureCount: 0,
      lastFailureAt: null,
    };
    try {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await this.prisma.$transaction(async (tx) => {
            const existing = await tx.pushSubscription.findUnique({
              where: { endpointHash: hash },
              select: { id: true },
            });
            if (existing !== null) {
              const row = await tx.pushSubscription.update({
                where: { id: existing.id },
                data,
                select: DEVICE_SELECT,
              });
              return { device: toDevice(row), created: false };
            }
            const lockKey = `push-devices:${user.id}`;
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
            const count = await tx.pushSubscription.count({
              where: { userId: user.id, companyId: user.companyId },
            });
            if (count >= PUSH_MAX_DEVICES_PER_USER) {
              throw new ConflictException(MSG_DEVICE_LIMIT);
            }
            const row = await tx.pushSubscription.create({
              data: { ...data, endpointHash: hash },
              select: DEVICE_SELECT,
            });
            return { device: toDevice(row), created: true };
          });
        } catch (error) {
          // Two saves of the same browser at once: the second one updates.
          if (attempt === 0 && hasCode(error, 'P2002')) continue;
          throw error;
        }
      }
    } catch (error) {
      throw this.fail('save', error, MSG_SAVE_FAILED);
    }
  }

  async remove(user: AuthUser, id: string): Promise<{ id: string }> {
    try {
      const result = await this.prisma.pushSubscription.deleteMany({
        where: { id, userId: user.id, companyId: user.companyId },
      });
      if (result.count === 0) throw new NotFoundException(MSG_DEVICE_NOT_FOUND);
      return { id };
    } catch (error) {
      throw this.fail('remove', error, MSG_SAVE_FAILED);
    }
  }

  /** Devices with the current key for these people, newest first. */
  async currentDevices(userIds: readonly string[]): Promise<
    Map<
      string,
      {
        id: string;
        companyId: string;
        endpoint: string;
        p256dh: string;
        auth: string;
        failureCount: number;
      }[]
    >
  > {
    const keyId = this.currentKeyId();
    const result = new Map<
      string,
      {
        id: string;
        companyId: string;
        endpoint: string;
        p256dh: string;
        auth: string;
        failureCount: number;
      }[]
    >();
    if (keyId === null || userIds.length === 0) return result;
    const rows = await this.prisma.pushSubscription.findMany({
      where: { userId: { in: [...userIds] }, vapidKeyId: keyId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        userId: true,
        companyId: true,
        endpoint: true,
        p256dh: true,
        auth: true,
        failureCount: true,
      },
    });
    for (const row of rows) {
      const list = result.get(row.userId) ?? [];
      if (list.length < PUSH_MAX_DEVICES_PER_USER) list.push(row);
      result.set(row.userId, list);
    }
    return result;
  }

  /** A delivered push: the device is healthy again. */
  async markSuccess(id: string): Promise<void> {
    await this.prisma.pushSubscription.updateMany({
      where: { id },
      data: { lastSuccessAt: new Date(), failureCount: 0 },
    });
  }

  /**
   * A failed push (rate limit, server or network error): counts one failure
   * and deletes the device at `PUSH_MAX_CONSECUTIVE_FAILURES`. True when the
   * device was deleted.
   */
  async markFailure(id: string): Promise<boolean> {
    await this.prisma.pushSubscription.updateMany({
      where: { id },
      data: { failureCount: { increment: 1 }, lastFailureAt: new Date() },
    });
    const removed = await this.prisma.pushSubscription.deleteMany({
      where: { id, failureCount: { gte: PUSH_MAX_CONSECUTIVE_FAILURES } },
    });
    return removed.count > 0;
  }

  /** Expired, unsubscribed or key-mismatched: the device is gone. */
  async removeById(id: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { id } });
  }

  /** Deletes devices of inactive people, of an old key, or failing too long. */
  async cleanup(): Promise<void> {
    try {
      const keyId = this.currentKeyId();
      const result = await this.prisma.pushSubscription.deleteMany({
        where: {
          OR: [
            { user: { isActive: false } },
            ...(keyId === null ? [] : [{ vapidKeyId: { not: keyId } }]),
            { failureCount: { gte: PUSH_MAX_CONSECUTIVE_FAILURES } },
          ],
        },
      });
      if (result.count > 0) {
        this.logger.log(`[notifications:push] cleanup removed=${result.count}`);
      }
    } catch (error) {
      this.logger.error(`[notifications:push] cleanup ${describeError(error)}`);
    }
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    this.logger.error(`[notifications:push:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
