import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  NOTIFICATION_BODY_MAX_LENGTH,
  NOTIFICATION_TITLE_MAX_LENGTH,
} from '../common/constants';
import { describeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ListNotificationsDto } from './dto/list-notifications.dto';
import { NotificationsGateway } from './live/notifications.gateway';
import { isInAppLocked } from './notification-kinds';
import { NotificationPreferencesService } from './notification-preferences.service';
import type {
  FeedRow,
  NewNotification,
  NotificationItem,
  UnreadNotifications,
} from './notifications.types';
import { safeAppLink } from './notification-link';

export const MSG_NOTIFICATION_NOT_FOUND = 'Notification not found';
const MSG_LOAD_FAILED = 'Failed to load notifications';
const MSG_SAVE_FAILED = 'Failed to update notifications';

const SELECT = {
  id: true,
  kind: true,
  title: true,
  body: true,
  link: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

type Row = Prisma.NotificationGetPayload<{ select: typeof SELECT }>;

function toItem(row: Row): NotificationItem {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function cut(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * The feed's keyset filter. A position with no id (the feed's first run)
 * compares `createdAt` only, so no non-uuid text reaches the uuid column.
 */
export function feedWhere(
  since: Date,
  after?: { createdAt: Date; id: string | null },
): Prisma.NotificationWhereInput {
  if (after === undefined) return { createdAt: { gt: since } };
  // `gte`: a row at that very instant is not lost; seen ids stop a repeat.
  if (after.id === null) return { createdAt: { gte: after.createdAt } };
  return {
    OR: [
      { createdAt: { gt: after.createdAt } },
      { createdAt: after.createdAt, id: { gt: after.id } },
    ],
  };
}

/**
 * The only reader and writer of `Notification` (plan 17, 5.1). Reads are
 * always the caller's own: `userId` and `companyId` come from the signed-in
 * person. No title, body or link enters a log.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: NotificationPreferencesService,
    private readonly gateway: NotificationsGateway,
  ) {}

  async list(
    user: AuthUser,
    query: ListNotificationsDto,
  ): Promise<Paginated<NotificationItem>> {
    const where = { companyId: user.companyId, userId: user.id };
    try {
      const [rows, total] = await Promise.all([
        this.prisma.notification.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: SELECT,
        }),
        this.prisma.notification.count({ where }),
      ]);
      return {
        items: rows.map(toItem),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  async unreadCount(user: AuthUser): Promise<UnreadNotifications> {
    const where = {
      companyId: user.companyId,
      userId: user.id,
      readAt: null,
    };
    try {
      const [count, latest] = await Promise.all([
        this.prisma.notification.count({ where }),
        this.prisma.notification.findFirst({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: { id: true, title: true, link: true, createdAt: true },
        }),
      ]);
      return {
        count,
        latest:
          latest === null
            ? null
            : {
                id: latest.id,
                title: latest.title,
                link: latest.link,
                createdAt: latest.createdAt.toISOString(),
              },
      };
    } catch (error) {
      throw this.fail('unreadCount', error, MSG_LOAD_FAILED);
    }
  }

  async markAllRead(user: AuthUser): Promise<{ count: number }> {
    try {
      const result = await this.prisma.notification.updateMany({
        where: { companyId: user.companyId, userId: user.id, readAt: null },
        data: { readAt: new Date() },
      });
      if (result.count > 0) await this.emitRead(user, null);
      return { count: result.count };
    } catch (error) {
      throw this.fail('markAllRead', error, MSG_SAVE_FAILED);
    }
  }

  /** Idempotent: one that is already read stays as it was. */
  async markRead(user: AuthUser, id: string): Promise<NotificationItem> {
    const mine = { id, companyId: user.companyId, userId: user.id };
    try {
      const existing = await this.prisma.notification.findFirst({
        where: mine,
        select: SELECT,
      });
      if (existing === null) {
        throw new NotFoundException(MSG_NOTIFICATION_NOT_FOUND);
      }
      if (existing.readAt !== null) return toItem(existing);
      const changed = await this.prisma.notification.updateMany({
        where: { ...mine, readAt: null },
        data: { readAt: new Date() },
      });
      if (changed.count > 0) await this.emitRead(user, [id]);
      const row = await this.prisma.notification.findFirst({
        where: mine,
        select: SELECT,
      });
      if (row === null) throw new NotFoundException(MSG_NOTIFICATION_NOT_FOUND);
      return toItem(row);
    } catch (error) {
      throw this.fail('markRead', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * For the reminder engine. `ON CONFLICT (userId, dedupeKey) DO NOTHING`, so
   * a retry never makes a second one. True when a row was written. With `db`
   * it joins the caller's transaction (plan 19b, 5.8).
   */
  async create(
    input: NewNotification,
    db: Pick<
      Prisma.TransactionClient,
      'notification' | 'notificationPreference'
    > = this.prisma,
  ): Promise<boolean> {
    // Only a lead notice can be turned off in the bell (a CHECK), so the
    // other kinds skip the read (plan 28c, 5.8).
    if (
      !isInAppLocked(input.kind) &&
      (await this.preferences.mutedInApp(db, input.userId, input.kind))
    ) {
      return false;
    }
    const result = await db.notification.createMany({
      data: [
        {
          companyId: input.companyId,
          userId: input.userId,
          kind: input.kind,
          title: cut(input.title.trim(), NOTIFICATION_TITLE_MAX_LENGTH),
          body: cut(input.body, NOTIFICATION_BODY_MAX_LENGTH),
          link: safeAppLink(input.link),
          dedupeKey: input.dedupeKey,
        },
      ],
      skipDuplicates: true,
    });
    return result.count > 0;
  }

  // --- live feed and push (plan 28c, 5.3 to 5.5) ----------------------------

  /** The database clock, so the feed and the push age never depend on this server's clock. */
  async dbNow(): Promise<Date> {
    const rows = await this.prisma.$queryRaw<
      { now: Date }[]
    >`SELECT now() AS now`;
    return rows[0]?.now ?? new Date();
  }

  /**
   * Committed rows created after `since`, oldest first (keyset on
   * `createdAt, id`). `after` continues a page. No title, body or link text
   * is needed, only what the feed routes on and the push link.
   */
  async feedSince(
    since: Date,
    limit: number,
    after?: { createdAt: Date; id: string | null },
  ): Promise<FeedRow[]> {
    return this.prisma.notification.findMany({
      where: feedWhere(since, after),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit,
      select: {
        id: true,
        companyId: true,
        userId: true,
        kind: true,
        link: true,
        createdAt: true,
      },
    });
  }

  /** Full items of one person's notices, for the live event. Own rows only. */
  async itemsOf(
    companyId: string,
    userId: string,
    ids: readonly string[],
  ): Promise<NotificationItem[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.notification.findMany({
      where: { companyId, userId, id: { in: [...ids] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: SELECT,
    });
    return rows.map(toItem);
  }

  /** One person's unread number. */
  unreadTotal(companyId: string, userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { companyId, userId, readAt: null },
    });
  }

  /** At most once per notice: true only for the run that set `pushStartedAt`. */
  async claimPush(id: string): Promise<boolean> {
    const result = await this.prisma.notification.updateMany({
      where: { id, pushStartedAt: null },
      data: { pushStartedAt: new Date() },
    });
    return result.count === 1;
  }

  /** After a mark: tells the person's other tabs. Never fails the request. */
  private async emitRead(user: AuthUser, ids: string[] | null): Promise<void> {
    try {
      const unreadCount = await this.unreadTotal(user.companyId, user.id);
      await this.gateway.emitToUser(user.id, user.companyId, [
        { event: 'notification:read', payload: { ids, unreadCount } },
      ]);
    } catch (error) {
      this.logger.error(`[notifications:emitRead] ${describeError(error)}`);
    }
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    this.logger.error(`[notifications:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
