import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import type { AuthUser } from '../common/types/auth-user';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';
import { isInAppLocked, PREFERENCE_KINDS } from './notification-kinds';
import type {
  NotificationKind,
  NotificationPreferenceItem,
  NotificationPreferences,
} from './notifications.types';

export const MSG_ALWAYS_IN_BELL = 'This notice always shows in the bell';
const MSG_LOAD_FAILED = 'Failed to load notification settings';
const MSG_SAVE_FAILED = 'Failed to save notification settings';

/** The key of a person and kind in a set. */
export function preferenceKey(userId: string, kind: NotificationKind): string {
  return `${userId}|${kind}`;
}

/**
 * Per-person notice settings (plan 28c, 5.9). No row means the defaults (bell
 * on, push on); a row exists only while it differs. Every route is the
 * caller's own: `userId` and `companyId` come from the signed-in person.
 */
@Injectable()
export class NotificationPreferencesService {
  private readonly logger = new Logger(NotificationPreferencesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser): Promise<NotificationPreferences> {
    try {
      return await this.load(this.prisma, user);
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  async update(
    user: AuthUser,
    dto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreferences> {
    dto.items.forEach((item, index) => {
      if (!item.inApp && isInAppLocked(item.kind)) {
        throw fieldError(`items.${index}.inApp`, MSG_ALWAYS_IN_BELL);
      }
    });
    try {
      return await this.prisma.$transaction(async (tx) => {
        for (const item of dto.items) {
          const mine = {
            userId: user.id,
            companyId: user.companyId,
            kind: item.kind,
          };
          if (item.inApp && item.push) {
            await tx.notificationPreference.deleteMany({ where: mine });
          } else {
            await tx.notificationPreference.upsert({
              where: { userId_kind: { userId: user.id, kind: item.kind } },
              create: { ...mine, inApp: item.inApp, push: item.push },
              update: { inApp: item.inApp, push: item.push },
            });
          }
        }
        return this.load(tx, user);
      });
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  /** True when this person turned this kind off in the bell. */
  async mutedInApp(
    db: Pick<Prisma.TransactionClient, 'notificationPreference'>,
    userId: string,
    kind: NotificationKind,
  ): Promise<boolean> {
    const row = await db.notificationPreference.findFirst({
      where: { userId, kind, inApp: false },
      select: { id: true },
    });
    return row !== null;
  }

  /**
   * The `preferenceKey`s among these people and kinds that turned push off
   * (the feed's claim step, plan 28c, 5.5). One query.
   */
  async pushDisabled(userIds: readonly string[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const rows = await this.prisma.notificationPreference.findMany({
      where: { userId: { in: [...userIds] }, push: false },
      select: { userId: true, kind: true },
    });
    return new Set(rows.map((row) => preferenceKey(row.userId, row.kind)));
  }

  private async load(
    db: Pick<Prisma.TransactionClient, 'notificationPreference'>,
    user: AuthUser,
  ): Promise<NotificationPreferences> {
    const rows = await db.notificationPreference.findMany({
      where: { userId: user.id, companyId: user.companyId },
      select: { kind: true, inApp: true, push: true },
    });
    const stored = new Map(rows.map((row) => [row.kind, row]));
    const items: NotificationPreferenceItem[] = PREFERENCE_KINDS.map(
      (kind) => ({
        kind,
        inApp: stored.get(kind)?.inApp ?? true,
        push: stored.get(kind)?.push ?? true,
        inAppLocked: isInAppLocked(kind),
      }),
    );
    return { items };
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    this.logger.error(
      `[notifications:preferences:${method}] ${describeError(error)}`,
    );
    return new InternalServerErrorException(fallbackMessage);
  }
}
