import { Injectable, Logger } from '@nestjs/common';
import { AUDIT_INSERT_CHUNK } from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import type { AuditEntity, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { UserRef } from '../users/users.types';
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
  type HistoryEntity,
  type HistoryItem,
} from './audit.types';

type AuditDb = Pick<Prisma.TransactionClient, 'auditLog'>;

/** Keys that must never be stored, whatever the caller passes. */
const FORBIDDEN_KEY = /pass|hash|token|secret|link|url/i;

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
   * One page of a record's history, newest first. The caller has already
   * loaded the record in the user's scope. Company ids in payloads resolve
   * only through `resolveAccountNames` (the reader's own ACCOUNTS scope).
   */
  async history(
    user: AuthUser,
    entity: HistoryEntity,
    entityId: string,
    page: number,
    limit: number,
    resolveAccountNames: AccountNameResolver,
    resolveSourceNames?: AccountNameResolver,
    resolveContactNames?: AccountNameResolver,
  ): Promise<Paginated<HistoryItem>> {
    const where: Prisma.AuditLogWhereInput = {
      companyId: user.companyId,
      entity: entity satisfies AuditEntity,
      entityId,
      action: { in: [...RECORD_HISTORY_ACTIONS[entity]] },
    };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          action: true,
          createdAt: true,
          actorId: true,
          before: true,
          after: true,
        },
      }),
    ]);
    const historyRows: HistoryRow[] = rows;
    const refs = collectHistoryRefs(historyRows);
    const [users, accountNames, sourceNames, contactNames] = await Promise.all([
      this.loadUsers(user.companyId, refs.userIds),
      refs.accountIds.length > 0
        ? resolveAccountNames(refs.accountIds)
        : Promise.resolve(new Map<string, string>()),
      refs.sourceIds.length > 0 && resolveSourceNames !== undefined
        ? resolveSourceNames(refs.sourceIds)
        : Promise.resolve(new Map<string, string>()),
      refs.contactIds.length > 0 && resolveContactNames !== undefined
        ? resolveContactNames(refs.contactIds)
        : Promise.resolve(new Map<string, string>()),
    ]);
    return {
      items: toHistoryItems(
        historyRows,
        users,
        accountNames,
        sourceNames,
        contactNames,
      ),
      total,
      page,
      limit,
    };
  }

  private async loadUsers(
    companyId: string,
    ids: string[],
  ): Promise<Map<string, UserRef>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.user.findMany({
      where: { companyId, id: { in: ids } },
      select: { id: true, name: true, isActive: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }
}
