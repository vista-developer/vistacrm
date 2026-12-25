import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AUDIT_INSERT_CHUNK } from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import type { AuditEntity, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  afterCursor,
  type CursorBound,
  type TimelineCursor,
} from '../common/timeline-page';
import { PERSON_REF_SELECT } from '../common/person-ref';
import type { PersonRef } from '../users/users.types';
import {
  collectHistoryRefs,
  toHistoryItems,
  type HistoryRow,
} from './audit-history';
import {
  ACTION_ENTITY,
  AUDIT_FIELD_ALLOW_LIST,
  RECORD_HISTORY_ACTIONS,
  type AccountNameResolver,
  type AuditActor,
  type AuditEntry,
  type AuditRowInput,
  type ExportAuditValues,
  type HistoryEntity,
  type HistoryItem,
} from './audit.types';

type AuditDb = Pick<Prisma.TransactionClient, 'auditLog'>;

/** How ids in a history payload become names the reader may see. */
export type HistoryResolvers = {
  accounts: AccountNameResolver;
  sources?: AccountNameResolver;
  contacts?: AccountNameResolver;
};

/** A stored row with its sort key. `item` is null for an action History does not show. */
export type HistorySliceRow = {
  at: Date;
  id: string;
  item: HistoryItem | null;
};

/** A stored row of a service work item's history, newest first. */
export type WorkHistoryRow = {
  id: string;
  at: Date;
  action: string;
  actorId: string | null;
  before: unknown;
  after: unknown;
};

/** The actions that show in a piece of service work's History (plan 24, 5.14). */
const WORK_HISTORY_ACTIONS = [
  'servicecycle.status_changed',
  'servicecycle.updated',
  'servicecycle.assigned',
  'servicecycle.due_changed',
  'servicecycle.documents_requested',
  'servicecycle.documents_stopped',
] as const;

function idOf(payload: unknown, key: string): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
}

/** Keys that must never be stored, whatever the caller passes. */
export const FORBIDDEN_KEY = /pass|hash|token|secret|link|url/i;

/** Carries no message from the database: those can quote the row. */
export class AuditWriteError extends Error {
  readonly code: string | undefined;

  constructor(code: string | undefined) {
    super(code ? `Audit write failed (${code})` : 'Audit write failed');
    this.name = 'AuditWriteError';
    this.code = code;
  }
}

function cleanMap(
  allowed: readonly string[] | undefined,
  map: object | undefined,
): object | undefined {
  if (map === undefined) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(map as Record<string, unknown>)) {
    if (allowed !== undefined && !allowed.includes(key)) continue;
    if (FORBIDDEN_KEY.test(key)) continue;
    out[key] = value;
  }
  return Object.keys(out).length === 0 ? undefined : out;
}

/**
 * Rows to insert, pure. Field maps are cut down to the allow-list for their
 * action, when it has one; forbidden keys are dropped for every action. An
 * update or assignment change with nothing left writes no row.
 */
export function buildAuditRows(
  actor: AuditActor,
  entries: AuditEntry[],
): AuditRowInput[] {
  const rows: AuditRowInput[] = [];
  for (const entry of entries) {
    const payload = entry as { before?: object; after?: object };
    let before = payload.before;
    let after = payload.after;
    const allowed = AUDIT_FIELD_ALLOW_LIST[entry.action];
    before = cleanMap(allowed, before);
    after = cleanMap(allowed, after);
    if (allowed !== undefined) {
      const isDiff =
        entry.action.endsWith('.updated') ||
        entry.action === 'user.assignment_changed';
      if (isDiff && after === undefined) continue;
    }
    rows.push({
      companyId: actor.companyId,
      actorId: actor.id,
      action: entry.action,
      entity: ACTION_ENTITY[entry.action],
      entityId: entry.entityId,
      ...(before === undefined ? {} : { before: before }),
      ...(after === undefined ? {} : { after: after }),
    });
  }
  return rows;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Appends rows inside the caller's transaction, so the change and its row
   * commit or fail together. There is no update or delete here. A failure
   * logs the error class and code only, never values.
   */
  async record(
    tx: AuditDb,
    actor: AuditActor,
    entries: AuditEntry[],
  ): Promise<void> {
    const rows = buildAuditRows(actor, entries);
    try {
      for (let i = 0; i < rows.length; i += AUDIT_INSERT_CHUNK) {
        await tx.auditLog.createMany({
          data: rows.slice(i, i + AUDIT_INSERT_CHUNK),
        });
      }
    } catch (error) {
      const meta = (
        error as {
          meta?: {
            code?: unknown;
            driverAdapterError?: { cause?: { originalCode?: unknown } };
          };
        } | null
      )?.meta;
      const rawCode =
        meta?.driverAdapterError?.cause?.originalCode ??
        meta?.code ??
        (error as { code?: unknown } | null)?.code;
      const code =
        typeof rawCode === 'string' && /^(?:P\d{4}|[0-9A-Z]{5})$/.test(rawCode)
          ? rawCode
          : undefined;
      this.logger.error(
        code
          ? `[audit:record] Audit insert failed (${code})`
          : '[audit:record] Audit insert failed',
      );
      throw new AuditWriteError(code);
    }
  }

  /**
   * One row for one export (plan 27, B2.6): the list, the format, the row
   * count, the column keys, the names of the filters that were set and how many
   * ids were selected. Never a filter value, search text or id. A failure
   * throws, so no file is sent.
   */
  async recordExport(user: AuthUser, input: ExportAuditValues): Promise<void> {
    await this.record(this.prisma, user, [
      {
        action: 'dataexport.downloaded',
        entityId: randomUUID(),
        after: {
          list: input.list,
          format: input.format,
          rows: input.rows,
          columns: input.columns,
          filters: input.filters,
          selection: input.selection,
          ...(input.table === undefined ? {} : { table: input.table }),
        },
      },
    ]);
  }

  /**
   * How many contacts the latest `proforma.sent` row of a proforma names
   * (plan 23, 4.3): a count only, never an id or a name. Zero when the row has
   * none (sent by hand) or there is no row.
   */
  async sentContactCount(
    companyId: string,
    proformaId: string,
  ): Promise<number> {
    const row = await this.prisma.auditLog.findFirst({
      where: {
        companyId,
        entity: 'PROFORMA',
        entityId: proformaId,
        action: 'proforma.sent',
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { after: true },
    });
    const after = row?.after;
    if (typeof after !== 'object' || after === null || Array.isArray(after)) {
      return 0;
    }
    const ids = (after as Record<string, unknown>)['contactIds'];
    return Array.isArray(ids) ? ids.length : 0;
  }

  /**
   * The next `take` rows of a record's history after `cursor`, newest first
   * (plan 14, 5.4), each with the key it sorts by. The caller has already
   * loaded the record in the user's scope. Company, contact and source ids in
   * payloads resolve only through the caller's resolvers, which apply the
   * reader's own scope.
   */
  async historySlice(
    user: AuthUser,
    entity: HistoryEntity,
    entityId: string,
    cursor: TimelineCursor | null,
    take: number,
    resolvers: HistoryResolvers,
  ): Promise<HistorySliceRow[]> {
    const bound = afterCursor('H', cursor);
    const where: Prisma.AuditLogWhereInput = {
      companyId: user.companyId,
      entity: entity satisfies AuditEntity,
      entityId,
      action: { in: [...RECORD_HISTORY_ACTIONS[entity]] },
      ...(bound === null ? {} : this.boundWhere(bound)),
    };
    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take,
      select: {
        id: true,
        action: true,
        createdAt: true,
        actorId: true,
        before: true,
        after: true,
      },
    });
    const historyRows: HistoryRow[] = rows;
    const refs = collectHistoryRefs(historyRows);
    const none = (): Promise<Map<string, string>> =>
      Promise.resolve(new Map<string, string>());
    const [users, accountNames, sourceNames, contactNames] = await Promise.all([
      this.loadUsers(user.companyId, refs.userIds),
      refs.accountIds.length > 0 ? resolvers.accounts(refs.accountIds) : none(),
      refs.sourceIds.length > 0 && resolvers.sources !== undefined
        ? resolvers.sources(refs.sourceIds)
        : none(),
      refs.contactIds.length > 0 && resolvers.contacts !== undefined
        ? resolvers.contacts(refs.contactIds)
        : none(),
    ]);
    return historyRows.map((row) => ({
      at: row.createdAt,
      id: row.id,
      item:
        toHistoryItems(
          [row],
          users,
          accountNames,
          sourceNames,
          contactNames,
        )[0] ?? null,
    }));
  }

  /**
   * The next `take` rows of one piece of service work's history after
   * `cursor`, newest first (plan 24, 4.1), with the people they name. The
   * caller has already loaded the work in the reader's scope.
   */
  async workHistory(
    companyId: string,
    entityId: string,
    cursor: TimelineCursor | null,
    take: number,
  ): Promise<{ rows: WorkHistoryRow[]; users: Map<string, PersonRef> }> {
    const bound = afterCursor('H', cursor);
    const rows = await this.prisma.auditLog.findMany({
      where: {
        companyId,
        entity: 'SERVICE_CYCLE',
        entityId,
        action: { in: [...WORK_HISTORY_ACTIONS] },
        ...(bound === null ? {} : this.boundWhere(bound)),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take,
      select: {
        id: true,
        action: true,
        createdAt: true,
        actorId: true,
        before: true,
        after: true,
      },
    });
    const ids = new Set<string>();
    for (const row of rows) {
      if (row.actorId !== null) ids.add(row.actorId);
      const from = idOf(row.before, 'assigneeId');
      const to = idOf(row.after, 'assigneeId');
      if (from !== null) ids.add(from);
      if (to !== null) ids.add(to);
    }
    const users = await this.loadUsers(companyId, [...ids]);
    return {
      rows: rows.map((row) => ({
        id: row.id,
        at: row.createdAt,
        action: row.action,
        actorId: row.actorId,
        before: row.before,
        after: row.after,
      })),
      users,
    };
  }

  private boundWhere(bound: CursorBound): Prisma.AuditLogWhereInput {
    switch (bound.mode) {
      case 'before':
        return { createdAt: { lt: bound.at } };
      case 'upTo':
        return { createdAt: { lte: bound.at } };
      case 'afterId':
        return {
          OR: [
            { createdAt: { lt: bound.at } },
            { createdAt: bound.at, id: { gt: bound.id } },
          ],
        };
      default: {
        const unreachable: never = bound;
        return unreachable;
      }
    }
  }

  private async loadUsers(
    companyId: string,
    ids: string[],
  ): Promise<Map<string, PersonRef>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.user.findMany({
      where: { companyId, id: { in: ids } },
      select: PERSON_REF_SELECT,
    });
    return new Map(rows.map((row) => [row.id, row]));
  }
}
