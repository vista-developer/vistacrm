import {
  BadRequestException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import {
  AUDIT_LOG_DEFAULT_DAYS,
  AUDIT_LOG_RANGE_MAX_DAYS,
} from '../common/constants';
import {
  addLocalDays,
  companyDay,
  parseLocalDate,
  startOfDay,
} from '../common/company-time';
import { describeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import type { ListAuditLogDto } from './dto/list-audit-log.dto';
import { KNOWN_ACTIONS, actionsOfKinds, kindOfAction } from './audit-kinds';
import { toAuditChanges, userIdsIn } from './audit-log-view';
import type {
  AuditLogItem,
  AuditLogPage,
  AuditPerson,
  AuditPersonOption,
} from './audit-log.types';

const MSG_LOAD_FAILED = 'The audit log could not be loaded. Try again.';
const MSG_BAD_DATE = 'Enter a valid date';
const MSG_RANGE = `Choose at most ${AUDIT_LOG_RANGE_MAX_DAYS} days`;
const MSG_ORDER = 'The start date must be on or before the end date';
const UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 86_400_000;

type DateWindow = { from: string; to: string };

function fieldError(field: string, message: string): BadRequestException {
  return new BadRequestException({
    message,
    fieldErrors: { [field]: [message] },
  });
}

/** Whole days between two valid calendar dates. */
function daysBetween(from: string, to: string): number {
  const a = parseLocalDate(from);
  const b = parseLocalDate(to);
  if (a === null || b === null) return 0;
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) -
      Date.UTC(a.year, a.month - 1, a.day)) /
      DAY_MS,
  );
}

/**
 * The company dates a query covers, inclusive. Default: the last
 * AUDIT_LOG_DEFAULT_DAYS days up to company today. Pure.
 */
export function resolveWindow(
  query: Pick<ListAuditLogDto, 'from' | 'to'>,
  today: string,
): DateWindow {
  if (query.from !== undefined && parseLocalDate(query.from) === null) {
    throw fieldError('from', MSG_BAD_DATE);
  }
  if (query.to !== undefined && parseLocalDate(query.to) === null) {
    throw fieldError('to', MSG_BAD_DATE);
  }
  const to = query.to ?? today;
  const from = query.from ?? addLocalDays(to, -(AUDIT_LOG_DEFAULT_DAYS - 1));
  const span = daysBetween(from, to);
  if (span < 0) throw fieldError('from', MSG_ORDER);
  if (span > AUDIT_LOG_RANGE_MAX_DAYS) throw fieldError('from', MSG_RANGE);
  return { from, to };
}

/**
 * Read side of the audit log (plan 27, Part D). Whole company only: the
 * `AUDIT_LOG.view` right has no scope. Writes nothing and joins no records.
 */
@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  async list(user: AuthUser, query: ListAuditLogDto): Promise<AuditLogPage> {
    const window = resolveWindow(
      query,
      companyDay(new Date(), user.company.timezone),
    );
    const timeZone = user.company.timezone;
    const where = this.where(user.companyId, query, window, timeZone);
    try {
      const [total, rows] = await Promise.all([
        this.prisma.auditLog.count({ where }),
        this.prisma.auditLog.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: {
            id: true,
            createdAt: true,
            actorId: true,
            action: true,
            entity: true,
            entityId: true,
            before: true,
            after: true,
          },
        }),
      ]);
      const ids = new Set<string>();
      for (const row of rows) {
        if (row.actorId !== null && UUID_SHAPE.test(row.actorId))
          ids.add(row.actorId);
        for (const id of userIdsIn(row.before, row.after, row.entity))
          ids.add(id);
      }
      const refs = await this.users.staffRefs(user.companyId, [...ids]);
      const people: Record<string, AuditPerson> = {};
      for (const ref of refs) {
        people[ref.id] = { name: ref.name, active: ref.isActive };
      }
      const items = rows.map((row): AuditLogItem => {
        const actor = row.actorId === null ? undefined : people[row.actorId];
        return {
          id: row.id,
          at: row.createdAt.toISOString(),
          actor:
            row.actorId === null || actor === undefined
              ? null
              : { id: row.actorId, name: actor.name, active: actor.active },
          action: row.action,
          kind: kindOfAction(row.action),
          entity: row.entity,
          entityId: row.entityId,
          changes: toAuditChanges(row.before, row.after),
        };
      });
      this.logger.log(`[audit:list] actor=${user.id} rows=${items.length}`);
      return {
        items,
        total,
        page: query.page,
        limit: query.limit,
        people,
      };
    } catch (error) {
      throw this.fail('list', error);
    }
  }

  /** Every user of the company, active first, then by name. */
  async people(user: AuthUser): Promise<AuditPersonOption[]> {
    try {
      const refs = await this.users.staffRefs(user.companyId);
      return refs
        .map((ref) => ({ id: ref.id, name: ref.name, active: ref.isActive }))
        .sort(
          (a, b) =>
            Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
        );
    } catch (error) {
      throw this.fail('people', error);
    }
  }

  private where(
    companyId: string,
    query: ListAuditLogDto,
    window: DateWindow,
    timeZone: string,
  ): Prisma.AuditLogWhereInput {
    const and: Prisma.AuditLogWhereInput[] = [];
    if (query.actorIds !== undefined && query.actorIds.length > 0) {
      const system = query.actorIds.includes('system');
      const ids = query.actorIds.filter((id) => id !== 'system');
      const or: Prisma.AuditLogWhereInput[] = [];
      if (ids.length > 0) or.push({ actorId: { in: ids } });
      if (system) or.push({ actorId: null });
      and.push({ OR: or });
    }
    if (query.entities !== undefined && query.entities.length > 0) {
      and.push({ entity: { in: query.entities } });
    }
    if (query.kinds !== undefined && query.kinds.length > 0) {
      const byKind: Prisma.AuditLogWhereInput = {
        action: { in: actionsOfKinds(query.kinds) },
      };
      // Unknown actions are shown as changes, so the Changed filter matches them too.
      and.push(
        query.kinds.includes('CHANGED')
          ? { OR: [byKind, { action: { notIn: [...KNOWN_ACTIONS] } }] }
          : byKind,
      );
    }
    return {
      companyId,
      createdAt: {
        gte: startOfDay(window.from, timeZone),
        lt: startOfDay(addLocalDays(window.to, 1), timeZone),
      },
      ...(query.entityId === undefined ? {} : { entityId: query.entityId }),
      ...(and.length === 0 ? {} : { AND: and }),
    };
  }

  private fail(method: string, error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    this.logger.error(`[audit:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(MSG_LOAD_FAILED);
  }
}
