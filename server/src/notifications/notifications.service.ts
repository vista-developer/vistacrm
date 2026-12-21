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
import type {
  NewNotification,
  NotificationItem,
  UnreadNotifications,
} from './notifications.types';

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

/** An app path only: the database refuses anything else. */
function safeLink(link: string | null): string | null {
  return link !== null && link.startsWith('/') && !link.startsWith('//')
    ? link
    : null;
}

/**
 * The only reader and writer of `Notification` (plan 17, 5.1). Reads are
 * always the caller's own: `userId` and `companyId` come from the signed-in
 * person. No title, body or link enters a log.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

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
      await this.prisma.notification.updateMany({
        where: { ...mine, readAt: null },
        data: { readAt: new Date() },
      });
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
    db: Pick<Prisma.TransactionClient, 'notification'> = this.prisma,
  ): Promise<boolean> {
    const result = await db.notification.createMany({
      data: [
        {
          companyId: input.companyId,
          userId: input.userId,
          kind: input.kind,
          title: cut(input.title.trim(), NOTIFICATION_TITLE_MAX_LENGTH),
          body: cut(input.body, NOTIFICATION_BODY_MAX_LENGTH),
          link: safeLink(input.link),
          dedupeKey: input.dedupeKey,
        },
      ],
      skipDuplicates: true,
    });
    return result.count > 0;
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
