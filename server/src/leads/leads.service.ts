import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { isEmail } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { AccountsService } from '../accounts/accounts.service';
import { diffFields, diffTagsById } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import { AUDIT_FIELD_ALLOW_LIST, type Via } from '../audit/audit.types';
import { hasPermission } from '../common/authorization/has-permission';
import {
  narrowingClauses,
  type ReportNarrowing,
} from '../common/authorization/report-narrowing';
import { startOfNextDay } from '../common/company-time';
import {
  isInScope,
  ownerScope,
  scopeUserIds,
} from '../common/authorization/owner-scope';
import {
  ACCOUNT_NAME_MAX_LENGTH,
  CONTACT_JOB_TITLE_MAX_LENGTH,
  CONTACT_SEARCH_MAX_WORDS,
  DEFAULT_TX_OPTIONS,
  LEAD_ASSIGNED_NAMES_MAX,
  LEAD_DUPLICATES_MAX,
  LEAD_NAME_MAX_LENGTH,
  LEAD_REQUIREMENT_MAX_LENGTH,
  SEARCH_CANDIDATES,
} from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import {
  normalizeCompanyName,
  normalizeDomain,
  normalizePhone,
  phoneSearchDigits,
  uniqueDomainOf,
} from '../common/normalize';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import type { RecordAccess } from '../common/types/record-access';
import { ContactsService } from '../contacts/contacts.service';
import type { SearchCandidate } from '../common/types/search';
import { mergeById } from '../common/types/search';
import { DealsService } from '../deals/deals.service';
import { FollowUpPlanService } from '../follow-up-plan/follow-up-plan.service';
import { LeadSourcesService } from '../lead-sources/lead-sources.service';
import {
  PermissionModule,
  Prisma,
  type FollowUpOutcome,
} from '../generated/prisma/client';
import {
  classifySkipped,
  type MovedRecord,
  type OwnedRecords,
  type RecordMove,
  type RecordOwner,
} from '../ownership/ownership.types';
import {
  MSG_UNDO_GONE,
  MSG_UNDO_LEAD_ARCHIVED,
  type UndoKind,
} from '../common/undo';
import { PERSON_REF_SELECT } from '../common/person-ref';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import { sortInWords } from '../common/export/export-about';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import type { ExportLeadsDto } from './dto/export-leads.dto';
import { describeLeadFilters, LEAD_EXPORT_SPEC } from './lead-export.columns';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { toTagRef } from '../tags/tag-color';
import { TagsService } from '../tags/tags.service';
import { UsersService } from '../users/users.service';
import type { CheckLeadDuplicatesDto } from './dto/check-lead-duplicates.dto';
import type { CreateLeadDto, UpdateLeadDto } from './dto/lead-fields.dto';
import type {
  LeadFollowUpFilter,
  LeadSort,
  ListLeadsDto,
} from './dto/list-leads.dto';
import {
  allowedDuplicateCheck,
  mergeDuplicates,
  type LeadCheckPart,
} from './lead-duplicates';
import { buildLeadAssignedMessage } from './lead-assigned-message';
import { createdRangeWhere } from './lead-created-range';
import { rankSources, type SourceRow } from './lead-source-rank';
import {
  foldOwnerCounts,
  ownerRows,
  type OwnerCounts,
  type OwnerLeadRow,
  type OwnerRef,
} from './lead-by-owner';
import {
  funnelCounts,
  type AlsoCounted,
  type FunnelCounts,
  type StatusCounts,
} from './lead-funnel';
import { readIntakeAnswers, toIntakeAnswers } from './lead-intake';
import { leadReport, type LeadReport } from './lead-report';
import { resolveStatus, statusAfterOutcome } from './lead-status';
import type {
  AutomaticLeadInput,
  LeadDetail,
  LeadDuplicateMatch,
  LeadDuplicateReason,
  LeadDuplicates,
  LeadDashboardCounts,
  LeadListItem,
  LeadStatus,
} from './leads.types';

type ConversionState = Prisma.LeadGetPayload<{
  select: { status: true; ownerId: true; archivedAt: true };
}>;

const MODULE = PermissionModule.LEADS;
const CONTACTS_MODULE = PermissionModule.CONTACTS;
const ACCOUNTS_MODULE = PermissionModule.ACCOUNTS;
const ACTIVITIES_MODULE = PermissionModule.ACTIVITIES;

export const MSG_LEAD_NOT_FOUND = 'Lead not found';
export const MSG_LEAD_ARCHIVED_CHANGES = 'Unarchive this lead to make changes';
export const MSG_LEAD_CONVERTED =
  'This lead is converted and can no longer be edited';
const MSG_ARCHIVED_READONLY = 'Unarchive this lead before editing it';
const MSG_ALREADY_ARCHIVED = 'This lead is already archived';
const MSG_NOT_ARCHIVED = 'This lead is not archived';
const MSG_BAD_PHONE = 'Enter a valid phone number';
const MSG_NOT_PENDING = 'This lead does not need assigning';
const MSG_NEEDS_CONTACT = 'Enter a phone number or an email';
const MSG_BAD_SOURCE = 'Choose an active lead source';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_DUP_EMPTY = 'Provide an email, a phone number or a company name';
const MSG_CHANGED =
  'This lead was just changed by someone else. Reload and try again';
const MSG_SAVE_FAILED = 'Failed to save lead';
const MSG_LOAD_FAILED = 'Failed to load leads';
const UPDATE_FIELDS = AUDIT_FIELD_ALLOW_LIST['lead.updated'] ?? [];

const USER_REF_SELECT = { id: true, name: true, isActive: true } as const;

const LIST_INCLUDE = {
  owner: { select: PERSON_REF_SELECT },
  source: { select: { id: true, name: true, isActive: true } },
  tags: {
    select: { tag: { select: { id: true, name: true, color: true } } },
    orderBy: { tag: { name: 'asc' } },
  },
} satisfies Prisma.LeadInclude;

const DETAIL_INCLUDE = {
  ...LIST_INCLUDE,
  createdBy: { select: USER_REF_SELECT },
} satisfies Prisma.LeadInclude;

type ListRecord = Prisma.LeadGetPayload<{ include: typeof LIST_INCLUDE }>;
type DetailRecord = Prisma.LeadGetPayload<{ include: typeof DETAIL_INCLUDE }>;
type LeadDb = Pick<
  Prisma.TransactionClient,
  'lead' | 'account' | 'contact' | 'deal'
>;
type LockMode = 'update' | 'change';

export type LeadUndoState = {
  convertedAt: Date;
  accountId: string;
  contactId: string;
  dealId: string | null;
  createdAccount: boolean;
  createdContact: boolean;
};
type LockedLead = { archivedAt: Date | null; status: string };

const SORT_MAP: Record<LeadSort, Prisma.LeadOrderByWithRelationInput> = {
  name: { name: 'asc' },
  '-name': { name: 'desc' },
  createdAt: { createdAt: 'asc' },
  '-createdAt': { createdAt: 'desc' },
  updatedAt: { updatedAt: 'asc' },
  '-updatedAt': { updatedAt: 'desc' },
  // Leads with no follow-up come last whichever way it sorts.
  nextFollowUpAt: { nextFollowUpAt: { sort: 'asc', nulls: 'last' } },
  '-nextFollowUpAt': { nextFollowUpAt: { sort: 'desc', nulls: 'last' } },
};

/** Trimmed and cut to the column limit; null when nothing is left. */
function cutOrNull(value: string | null, max: number): string | null {
  if (value === null) return null;
  const text = value.trim().slice(0, max).trim();
  return text === '' ? null : text;
}

type EmailParts = {
  email: string | null;
  normalizedEmail: string | null;
  normalizedDomain: string | null;
};
type PhoneParts = { phone: string | null; normalizedPhone: string | null };

@Injectable()
export class LeadsService implements OwnedRecords, RecordAccess {
  private readonly logger = new Logger(LeadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly contacts: ContactsService,
    private readonly tags: TagsService,
    private readonly sources: LeadSourcesService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    private readonly plan: FollowUpPlanService,
    private readonly notifications: NotificationsService,
  ) {}

  // --- RecordAccess (activities and files hang on leads through this) --------

  /** Where-fragment of the leads the reader may see; null without view. */
  viewWhere(user: AuthUser): Prisma.LeadWhereInput | null {
    return hasPermission(user, MODULE, 'view') ? this.scopeWhere(user) : null;
  }

  /**
   * Global search (plan 27): the list's scope, archived rule and search
   * clauses. Null without LEADS view, so the group is left out.
   */
  async searchCandidates(
    user: AuthUser,
    q: string,
    take: number,
  ): Promise<SearchCandidate[] | null> {
    if (!hasPermission(user, MODULE, 'view')) return null;
    const base: Prisma.LeadWhereInput = {
      ...this.scopeWhere(user),
      archivedAt: null,
    };
    const select = {
      id: true,
      name: true,
      companyName: true,
      email: true,
      phone: true,
      normalizedPhone: true,
      status: true,
      updatedAt: true,
    } satisfies Prisma.LeadSelect;
    const [prefix, matches] = await Promise.all([
      this.prisma.lead.findMany({
        where: {
          AND: [base, { name: { startsWith: q, mode: 'insensitive' } }],
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
        select,
      }),
      this.prisma.lead.findMany({
        where: { AND: [base, ...this.searchClauses(q)] },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take: SEARCH_CANDIDATES,
        select,
      }),
    ]);
    return mergeById(prefix, matches).map((row) => ({
      hit: {
        kind: 'LEAD',
        id: row.id,
        title: row.name,
        subtitle: row.companyName,
        detail: row.email ?? row.phone,
        status: row.status,
        archived: false,
      },
      matchText: [
        row.name,
        row.companyName,
        row.email,
        row.normalizedPhone,
        row.phone,
      ]
        .filter((text): text is string => text !== null)
        .map((text) => text.toLowerCase()),
      updatedAt: row.updatedAt,
    }));
  }

  async assertCanView(
    user: AuthUser,
    id: string,
  ): Promise<{ readOnly: boolean; ownerId: string; status: LeadStatus }> {
    if (!hasPermission(user, MODULE, 'view')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      const row = await this.prisma.lead.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: { archivedAt: true, status: true, ownerId: true },
      });
      if (!row) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
      return {
        readOnly: row.archivedAt !== null || row.status === 'CONVERTED',
        ownerId: row.ownerId,
        status: row.status,
      };
    } catch (error) {
      throw this.fail('assertCanView', error, MSG_LOAD_FAILED);
    }
  }

  async lockForChange(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<void> {
    if (!hasPermission(user, MODULE, 'edit')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const row = await this.lockRow(tx, user, id, 'change');
    if (row.archivedAt !== null) {
      throw new ConflictException(MSG_LEAD_ARCHIVED_CHANGES);
    }
    if (row.status === 'CONVERTED') {
      throw new ConflictException(MSG_LEAD_CONVERTED);
    }
  }

  /** See `RecordAccess.lockForFollowUp`: no permission check. */
  async lockForFollowUp(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
  ): Promise<{ ownerId: string; readOnly: boolean } | null> {
    const [row] = await tx.$queryRaw<
      { ownerId: string; archivedAt: Date | null; status: string }[]
    >`
      SELECT "ownerId"::text AS "ownerId", "archivedAt", "status"::text AS "status"
      FROM "Lead"
      WHERE "id" = ${id}::uuid AND "companyId" = ${companyId}::uuid
      FOR NO KEY UPDATE`;
    return row
      ? {
          ownerId: row.ownerId,
          readOnly: row.archivedAt !== null || row.status === 'CONVERTED',
        }
      : null;
  }

  // --- follow-ups (plan 15) --------------------------------------------------

  /**
   * Saves the copy of the lead's earliest open follow-up. Raw SQL on purpose:
   * `updatedAt` stays as it is, so the `If-Match` check behind the status Undo
   * keeps working after a plan starts. Written only here.
   */
  async setNextFollowUp(
    tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
    companyId: string,
    leadId: string,
    at: Date | null,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE "Lead" SET "nextFollowUpAt" = ${at}::timestamptz
      WHERE "id" = ${leadId}::uuid AND "companyId" = ${companyId}::uuid`;
  }

  /**
   * Edit on the lead, row locked FOR UPDATE, for starting or stopping its plan
   * by hand. 404 out of scope, 409 archived or converted.
   */
  async lockForFollowUpPlan(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<{ id: string; ownerId: string; status: LeadStatus }> {
    if (!hasPermission(user, MODULE, 'edit')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const locked = await this.lockRow(tx, user, id, 'update');
    if (locked.archivedAt !== null) {
      throw new ConflictException(MSG_LEAD_ARCHIVED_CHANGES);
    }
    if (locked.status === 'CONVERTED') {
      throw new ConflictException(MSG_LEAD_CONVERTED);
    }
    const state = await this.conversionState(tx, user, id);
    return { id, ownerId: state.ownerId, status: state.status };
  }

  /** Saves the plan's effect on the lead's next date. */
  async saveFollowUpEffect(
    tx: Prisma.TransactionClient,
    companyId: string,
    leadId: string,
    effect: { touched: boolean; next: Date | null },
  ): Promise<void> {
    if (effect.touched) {
      await this.setNextFollowUp(tx, companyId, leadId, effect.next);
    }
  }

  /**
   * The status a finished follow-up's outcome sets (5.6). Needs edit on the
   * lead and the lead in scope. A status change is audited as any other and
   * runs the plan rules, so finishing a follow-up on a New lead can start the
   * plan. Other statuses stay as they are.
   */
  async applyOutcome(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    outcome: FollowUpOutcome,
    /** False when the finished follow-up was itself a step of a plan. */
    mayStartPlan: boolean,
  ): Promise<void> {
    if (!hasPermission(user, MODULE, 'edit')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const locked = await this.lockRow(tx, user, id, 'update');
    if (locked.archivedAt !== null) {
      throw new ConflictException(MSG_ARCHIVED_READONLY);
    }
    if (locked.status === 'CONVERTED') {
      throw new ConflictException(MSG_LEAD_CONVERTED);
    }
    const before = await tx.lead.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { status: true, ownerId: true, updatedAt: true },
    });
    if (!before) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
    const target = statusAfterOutcome(before.status, outcome);
    if (target === null) return;
    const written = await tx.lead.updateMany({
      where: {
        id,
        ...this.scopeWhere(user),
        archivedAt: null,
        status: before.status,
      },
      data: {
        status: target,
        updatedAt: new Date(
          Math.max(Date.now(), before.updatedAt.getTime() + 1),
        ),
      },
    });
    if (written.count === 0) throw new ConflictException(MSG_CHANGED);
    const auditChange = diffFields(
      UPDATE_FIELDS,
      { status: before.status },
      { status: target },
    );
    if (auditChange) {
      await this.audit.record(tx, user, [
        { action: 'lead.updated', entityId: id, ...auditChange },
      ]);
    }
    const effect = await this.plan.onStatusChange(tx, user, {
      leadId: id,
      ownerId: before.ownerId,
      from: before.status,
      to: target,
      mayStart: mayStartPlan,
    });
    await this.saveFollowUpEffect(tx, user.companyId, id, effect);
  }

  // --- OwnedRecords (reassign and handover) ----------------------------------

  async reassign(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    records: RecordOwner[],
    newOwnerId: string,
    via: Via,
  ): Promise<RecordMove> {
    const candidates = records.filter(
      (record) => record.ownerId !== newOwnerId,
    );
    const written =
      candidates.length === 0
        ? []
        : await tx.lead.updateManyAndReturn({
            where: { ...this.scopeWhere(user), OR: candidates },
            data: {
              ownerId: newOwnerId,
              // Plan 28: an assigned lead is no longer waiting to be assigned.
              assignPendingSince: null,
              updatedAt: new Date(),
            },
            select: { id: true },
          });
    const movedIds = new Set(written.map((row) => row.id));
    const moved = records
      .filter(({ id }) => movedIds.has(id))
      .map(({ id, ownerId }) => ({ id, fromOwnerId: ownerId }));
    const missed = records.filter(({ id }) => !movedIds.has(id));
    const visible =
      missed.length === 0
        ? []
        : await tx.lead.findMany({
            where: {
              ...this.scopeWhere(user),
              id: { in: missed.map(({ id }) => id) },
            },
            select: { id: true, ownerId: true },
          });
    await this.recordMoves(tx, user, moved, newOwnerId, via);
    // One notice per operation (plan 28c, 5.8). A rolled-back or retried
    // transaction leaves none: it is written in the same transaction.
    await this.notifyAssigned(
      tx,
      user,
      moved.map(({ id }) => id),
      newOwnerId,
      `lead-assigned:${randomUUID()}`,
    );
    return { moved, skipped: classifySkipped(missed, visible, newOwnerId) };
  }

  async ownedIds(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    ownerId: string,
    limit: number,
  ): Promise<string[]> {
    const rows = await tx.lead.findMany({
      where: { ...this.scopeWhere(user), AND: { ownerId } },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  countOwned(
    db: Prisma.TransactionClient,
    user: AuthUser,
    ownerId: string,
  ): Promise<number> {
    return db.lead.count({
      where: { ...this.scopeWhere(user), AND: { ownerId } },
    });
  }

  /**
   * "You were given a lead" (plan 28c, 5.8), inside the caller's transaction.
   * Never for self-assignment; only when the new owner is active, may see
   * leads and has this owner in scope (a muted bell is checked by
   * `NotificationsService.create`). `ids` are in the order they were moved.
   */
  private async notifyAssigned(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    ids: readonly string[],
    newOwnerId: string,
    dedupeKey: string,
  ): Promise<void> {
    if (ids.length === 0 || newOwnerId === actor.id) return;
    const recipient = await this.users.recipientFor(
      actor.companyId,
      newOwnerId,
      tx,
    );
    if (
      recipient === null ||
      !recipient.isActive ||
      !hasPermission(recipient.access, MODULE, 'view') ||
      !isInScope(recipient.access, MODULE, newOwnerId)
    ) {
      return;
    }
    const shownIds = ids.slice(0, LEAD_ASSIGNED_NAMES_MAX);
    const rows = await tx.lead.findMany({
      where: { companyId: actor.companyId, id: { in: [...shownIds] } },
      select: { id: true, name: true, companyName: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const leads = shownIds.flatMap((id) => byId.get(id) ?? []);
    if (leads.length === 0) return;
    const message = buildLeadAssignedMessage({
      actorName: actor.name,
      recipientId: newOwnerId,
      leads,
      total: ids.length,
    });
    await this.notifications.create(
      {
        companyId: actor.companyId,
        userId: newOwnerId,
        kind: 'LEAD_ASSIGNED',
        title: message.title,
        body: message.body,
        link: message.link,
        dedupeKey,
      },
      tx,
    );
  }

  private recordMoves(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    moved: MovedRecord[],
    newOwnerId: string,
    via: Via,
  ): Promise<void> {
    return this.audit.record(
      tx,
      user,
      moved.map(({ id, fromOwnerId }) => ({
        action: 'lead.reassigned',
        entityId: id,
        before: { ownerId: fromOwnerId },
        after: { ownerId: newOwnerId, via },
      })),
    );
  }

  // --- reads -----------------------------------------------------------------

  /** The list's scope, archived rule, filters and search: one code path for the list and its export. */
  private listWhere(
    user: AuthUser,
    query: ListLeadsDto,
  ): Prisma.LeadWhereInput {
    const and: Prisma.LeadWhereInput[] = [
      query.archived ? { archivedAt: { not: null } } : { archivedAt: null },
    ];
    if (query.ownerIds?.length) and.push({ ownerId: { in: query.ownerIds } });
    if (query.sourceIds?.length) {
      and.push({ sourceId: { in: query.sourceIds } });
    }
    if (query.statuses?.length) and.push({ status: { in: query.statuses } });
    if (query.tagIds?.length) {
      and.push({ tags: { some: { tagId: { in: query.tagIds } } } });
    }
    if (query.needsAssigning === 'true') {
      and.push({ assignPendingSince: { not: null } });
    }
    if (query.followUps?.length) {
      const now = new Date();
      const tomorrow = startOfNextDay(now, user.company.timezone);
      and.push({
        OR: query.followUps.map((kind) =>
          this.followUpFilter(kind, now, tomorrow),
        ),
      });
    }
    const created = createdRangeWhere(query, user.company.timezone);
    if (created !== null) and.push(created);
    if (query.search) and.push(...this.searchClauses(query.search));

    return {
      ...this.scopeWhere(user),
      AND: and,
    };
  }

  async list(
    user: AuthUser,
    query: ListLeadsDto,
  ): Promise<Paginated<LeadListItem>> {
    const where = this.listWhere(user, query);
    try {
      const [total, rows] = await Promise.all([
        this.prisma.lead.count({ where }),
        this.prisma.lead.findMany({
          where,
          orderBy: [SORT_MAP[query.sort], { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: LIST_INCLUDE,
        }),
      ]);
      return {
        items: rows.map((row) => this.toListItem(user, row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  // --- export (plan 27, B2) ---------------------------------------------------

  /** The list's where-clause with the selected ids ANDed on; ids only narrow. */
  private exportWhere(
    user: AuthUser,
    query: ExportLeadsDto,
  ): Prisma.LeadWhereInput {
    const where = this.listWhere(user, query);
    return query.ids === undefined
      ? where
      : { AND: [where, { id: { in: query.ids } }] };
  }

  async exportCount(
    user: AuthUser,
    query: ExportLeadsDto,
  ): Promise<ExportCount> {
    assertCanExport(user, MODULE);
    const where = this.exportWhere(user, query);
    return countExport({ logger: this.logger }, user, LEAD_EXPORT_SPEC, () =>
      this.prisma.lead.count({ where }),
    );
  }

  async exportFile(user: AuthUser, query: ExportLeadsDto): Promise<ExportFile> {
    assertCanExport(user, MODULE);
    const where = this.exportWhere(user, query);
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: LEAD_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.lead.count({ where }),
          page: async (db, skip, take) => {
            const rows = await db.lead.findMany({
              where,
              orderBy: [SORT_MAP[query.sort], { id: 'asc' }],
              skip,
              take,
              include: LIST_INCLUDE,
            });
            return rows.map((row) => ({
              ...this.toListItem(user, row),
              requirement: row.requirement,
            }));
          },
        },
        describeFilters: () =>
          describeLeadFilters(query, {
            users: (ids) => this.users.namesByIds(user, MODULE, ids),
            tags: (ids) => this.tags.namesByIds(user, ids),
            sources: (ids) => this.sources.namesByIds(user, ids),
          }),
        search: query.search ?? null,
        sortedBy: sortInWords(query.sort),
      },
    );
  }

  /**
   * The dashboard's lead figures (plan 26): the same scope, archived rule and
   * where-fragments the list uses (`status=NEW`, the follow-up filter, Added
   * between), so each count equals the list's `total` for the same filters.
   * `ownerId` only narrows (My work); it never widens the scope.
   */
  async dashboardCounts(
    user: AuthUser,
    input: {
      ownerId?: string;
      followUps: boolean;
      added: {
        thisMonth: { from: string; to: string };
        lastMonth: { from: string; to: string };
        /** Last month up to the same day, for a like-for-like comparison. */
        lastMonthToDate?: { from: string; to: string };
      } | null;
    },
  ): Promise<LeadDashboardCounts> {
    try {
      const timeZone = user.company.timezone;
      // The owner only narrows: it is ANDed with the scope, never replaces it.
      const base: Prisma.LeadWhereInput = {
        ...this.scopeWhere(user),
        archivedAt: null,
        ...(input.ownerId === undefined
          ? {}
          : { AND: [{ ownerId: input.ownerId }] }),
      };
      const count = (extra: Prisma.LeadWhereInput): Promise<number> =>
        this.prisma.lead.count({ where: { AND: [base, extra] } });
      const now = new Date();
      const tomorrow = startOfNextDay(now, timeZone);
      const range = (from: string, to: string): Promise<number> => {
        const created = createdRangeWhere(
          { createdFrom: from, createdTo: to },
          timeZone,
        );
        return count(created ?? {});
      };
      const [
        notContacted,
        followUpLate,
        followUpToday,
        thisMonth,
        lastMonth,
        lastToDate,
      ] = await Promise.all([
        count({ status: 'NEW' }),
        input.followUps
          ? count(this.followUpFilter('OVERDUE', now, tomorrow))
          : Promise.resolve(null),
        input.followUps
          ? count(this.followUpFilter('TODAY', now, tomorrow))
          : Promise.resolve(null),
        input.added === null
          ? Promise.resolve(null)
          : range(input.added.thisMonth.from, input.added.thisMonth.to),
        input.added === null
          ? Promise.resolve(null)
          : range(input.added.lastMonth.from, input.added.lastMonth.to),
        input.added?.lastMonthToDate === undefined
          ? Promise.resolve(null)
          : range(
              input.added.lastMonthToDate.from,
              input.added.lastMonthToDate.to,
            ),
      ]);
      return {
        notContacted,
        followUpLate,
        followUpToday,
        addedThisMonth: thisMonth,
        addedLastMonth: lastMonth,
        addedLastMonthToDate: lastToDate,
      };
    } catch (error) {
      throw this.fail('dashboardCounts', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Leads received per owner (plan 26 A2.10): the cohort of `funnel` (reader's
   * scope, not archived, `added=from..to` in company time), counted by owner
   * and current status. The rows are the owners in the reader's scope. Names
   * only. The caller decides who may see it (Team or Company reach).
   */
  async countByOwner(
    user: AuthUser,
    window: { from: string; to: string },
  ): Promise<{ rows: OwnerLeadRow[]; totals: OwnerCounts }> {
    try {
      const created = createdRangeWhere(
        { createdFrom: window.from, createdTo: window.to },
        user.company.timezone,
      );
      const groups = await this.prisma.lead.groupBy({
        by: ['ownerId', 'status'],
        where: {
          AND: [this.scopeWhere(user), { archivedAt: null }, created ?? {}],
        },
        _count: { _all: true },
      });
      const counts = foldOwnerCounts(
        groups.map((group) => ({
          ownerId: group.ownerId,
          status: group.status,
          count: group._count._all,
        })),
      );
      const people =
        counts.size === 0
          ? []
          : await this.prisma.user.findMany({
              where: {
                companyId: user.companyId,
                id: { in: [...counts.keys()] },
              },
              select: { id: true, name: true, isActive: true },
            });
      const owners = new Map<string, OwnerRef>(
        people.map((person) => [
          person.id,
          { id: person.id, name: person.name, active: person.isActive },
        ]),
      );
      return ownerRows(counts, owners);
    } catch (error) {
      throw this.fail('countByOwner', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Where leads came from (plan 26 A2.11): the funnel's cohort (reader's
   * scope, not archived, `added=from..to` in company time) counted by source.
   */
  async countBySource(
    user: AuthUser,
    window: { from: string; to: string },
  ): Promise<{ rows: SourceRow[]; others: number; total: number }> {
    try {
      const created = createdRangeWhere(
        { createdFrom: window.from, createdTo: window.to },
        user.company.timezone,
      );
      const groups = await this.prisma.lead.groupBy({
        by: ['sourceId'],
        where: {
          AND: [this.scopeWhere(user), { archivedAt: null }, created ?? {}],
        },
        _count: { _all: true },
      });
      const ids = groups.flatMap((group) =>
        group.sourceId === null ? [] : [group.sourceId],
      );
      const named =
        ids.length === 0
          ? []
          : await this.prisma.leadSource.findMany({
              where: { companyId: user.companyId, id: { in: ids } },
              select: { id: true, name: true },
            });
      return rankSources(
        groups.map((group) => ({
          sourceId: group.sourceId,
          count: group._count._all,
        })),
        new Map(named.map((source) => [source.id, source.name])),
      );
    } catch (error) {
      throw this.fail('countBySource', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * The lead funnel of the dashboard (plan 26 A2): leads added from `from` to
   * `to` (company dates, both included) in the reader's scope and not
   * archived, and how far each has got today. The cohort is the list's own
   * `added=from..to` filter. The Won step is read only with DEALS view and
   * counts converted leads whose deal matches `DealsService.wonWhere`; without
   * it `won` is null, never zero.
   */
  async funnel(
    user: AuthUser,
    window: { from: string; to: string },
  ): Promise<{ funnel: FunnelCounts; alsoCounted: AlsoCounted }> {
    try {
      const created = createdRangeWhere(
        { createdFrom: window.from, createdTo: window.to },
        user.company.timezone,
      );
      const cohort: Prisma.LeadWhereInput = {
        AND: [this.scopeWhere(user), { archivedAt: null }, created ?? {}],
      };
      const [groups, won] = await Promise.all([
        this.prisma.lead.groupBy({
          by: ['status'],
          where: cohort,
          _count: { _all: true },
        }),
        hasPermission(user, 'DEALS', 'view')
          ? this.prisma.lead.count({
              where: {
                AND: [
                  cohort,
                  { status: 'CONVERTED' },
                  { convertedDeal: { is: this.deals.wonWhere(user) } },
                ],
              },
            })
          : Promise.resolve(null),
      ]);
      const statuses: StatusCounts = {};
      for (const group of groups) statuses[group.status] = group._count._all;
      return funnelCounts(statuses, won);
    } catch (error) {
      throw this.fail('funnel', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * The Sales report's lead part (plan 26 B.5.2). The cohort is the funnel's
   * (reader's scope, REPORTS scope and the staff filter on the owner, not
   * archived, `added=from..to` in company time) plus the source filter. One
   * count by owner, source and status; with DEALS view one more for the
   * converted leads whose deal is won (`DealsService.wonWhere`); then the
   * names of the owners and sources found. Names only, no contact details.
   */
  async report(
    user: AuthUser,
    window: { from: string; to: string },
    input: ReportNarrowing & { sourceIds?: readonly string[] | undefined },
  ): Promise<LeadReport> {
    try {
      const created = createdRangeWhere(
        { createdFrom: window.from, createdTo: window.to },
        user.company.timezone,
      );
      const cohort: Prisma.LeadWhereInput = {
        AND: [
          this.scopeWhere(user),
          ...narrowingClauses(user, input, 'ownerId'),
          { archivedAt: null },
          created ?? {},
          ...(input.sourceIds === undefined
            ? []
            : [{ sourceId: { in: [...input.sourceIds] } }]),
        ],
      };
      const [groups, wonGroups] = await Promise.all([
        this.prisma.lead.groupBy({
          by: ['ownerId', 'sourceId', 'status'],
          where: cohort,
          _count: { _all: true },
        }),
        hasPermission(user, 'DEALS', 'view')
          ? this.prisma.lead.groupBy({
              by: ['ownerId', 'sourceId'],
              where: {
                AND: [
                  cohort,
                  { status: 'CONVERTED' },
                  {
                    convertedDeal: {
                      is: this.deals.wonWhere(user, {
                        alsoScope: input.alsoScope,
                      }),
                    },
                  },
                ],
              },
              _count: { _all: true },
            })
          : Promise.resolve(null),
      ]);
      const ownerIds = [...new Set(groups.map((group) => group.ownerId))];
      const sourceIds = [
        ...new Set(
          groups.flatMap((group) =>
            group.sourceId === null ? [] : [group.sourceId],
          ),
        ),
      ];
      const [people, named] = await Promise.all([
        ownerIds.length === 0
          ? Promise.resolve([])
          : this.prisma.user.findMany({
              where: { companyId: user.companyId, id: { in: ownerIds } },
              select: { id: true, name: true, isActive: true },
            }),
        sourceIds.length === 0
          ? Promise.resolve([])
          : this.prisma.leadSource.findMany({
              where: { companyId: user.companyId, id: { in: sourceIds } },
              select: { id: true, name: true },
            }),
      ]);
      return leadReport(
        groups.map((group) => ({
          ownerId: group.ownerId,
          sourceId: group.sourceId,
          status: group.status,
          count: group._count._all,
        })),
        wonGroups === null
          ? null
          : wonGroups.map((group) => ({
              ownerId: group.ownerId,
              sourceId: group.sourceId,
              count: group._count._all,
            })),
        new Map<string, OwnerRef>(
          people.map((person) => [
            person.id,
            { id: person.id, name: person.name, active: person.isActive },
          ]),
        ),
        new Map(named.map((source) => [source.id, source.name])),
      );
    } catch (error) {
      throw this.fail('report', error, MSG_LOAD_FAILED);
    }
  }

  async get(user: AuthUser, id: string): Promise<LeadDetail> {
    try {
      return await this.loadDetail(this.prisma, user, id);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Warns about the same person or company already on file. Needs LEADS.view
   * from the route; contacts and companies are checked only with their own
   * view permission, since their services leave that to their routes.
   */
  async duplicates(
    user: AuthUser,
    query: CheckLeadDuplicatesDto,
  ): Promise<LeadDuplicates> {
    if (!query.email && !query.phone && !query.companyName) {
      throw new BadRequestException(MSG_DUP_EMPTY);
    }
    // Unusable email or phone is ignored, not rejected.
    const email =
      query.email && isEmail(query.email, { allow_utf8_local_part: false })
        ? query.email.toLowerCase()
        : null;
    const phoneResult = query.phone ? normalizePhone(query.phone) : null;
    const phone = phoneResult?.valid ? phoneResult.e164 : null;
    const companyKey = query.companyName
      ? normalizeCompanyName(query.companyName)
      : '';
    const domain = email === null ? null : this.domainOfEmail(email);

    try {
      const [leads, contacts, accounts] = await Promise.all([
        this.leadDuplicates(user, {
          email,
          phone,
          companyKey,
          domain,
          excludeId: query.excludeId,
        }),
        allowedDuplicateCheck(
          hasPermission(user, CONTACTS_MODULE, 'view') &&
            (email !== null || phone !== null),
          () =>
            this.contacts.duplicates(user, {
              email: email ?? undefined,
              phone: phone ?? undefined,
            }),
        ),
        allowedDuplicateCheck(
          hasPermission(user, ACCOUNTS_MODULE, 'view') &&
            (companyKey !== '' || domain !== null),
          () =>
            this.accounts.duplicates(user, {
              name: query.companyName,
              website: domain ?? undefined,
            }),
        ),
      ]);
      return mergeDuplicates({ leads, contacts, accounts });
    } catch (error) {
      throw this.fail('duplicates', error, MSG_LOAD_FAILED);
    }
  }

  // --- writes ----------------------------------------------------------------

  async create(user: AuthUser, dto: CreateLeadDto): Promise<LeadDetail> {
    try {
      const contact = this.contactParts(dto.email, dto.phone);
      const ownerId = dto.ownerId ?? user.id;
      if (ownerId !== user.id && !hasPermission(user, MODULE, 'assign')) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      const created = await this.write((tx) =>
        this.createWithin(tx, user, dto, ownerId, contact),
      );
      this.logger.log(
        `[leads:create] actor=${user.id} lead=${created.detail.id} changes=${created.changes.join(',')}`,
      );
      return created.detail;
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  private async createWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: CreateLeadDto,
    ownerId: string,
    contact: EmailParts & PhoneParts,
  ): Promise<{ detail: LeadDetail; changes: string[] }> {
    const id = await this.insertWithin(tx, user, dto, ownerId, contact);
    await this.notifyAssigned(
      tx,
      user,
      [id],
      ownerId,
      `lead-assigned:create:${id}`,
    );
    return {
      detail: await this.loadDetail(tx, user, id),
      changes: this.providedFields(dto),
    };
  }

  /**
   * One lead from an import file (plan 27, 5.6): the same checks, the same
   * row and the same `lead.created` audit row as the create form, with the
   * import's id added to the audit row. Always New. The caller holds the batch
   * transaction and has checked the importer's Create right. Throws what the
   * form would; the caller records it against the row.
   */
  async importWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: CreateLeadDto,
    ownerId: string,
    importJobId: string,
  ): Promise<void> {
    const contact = this.contactParts(dto.email, dto.phone);
    await this.insertWithin(tx, user, dto, ownerId, contact, importJobId);
  }

  /**
   * Plan 28, 5.6: one lead that arrived by itself (Meta). There is no signed-in
   * person: `createdById` stays null and `intakeKey` is set. The caller has
   * locked and checked `ownerId` (`UsersService.lockIntakeOwner`) and holds the
   * transaction. Always New, always marked Needs assigning. Relaxed only where
   * plan 10 allows it for automatic leads: an unusable email or phone is kept
   * as received with no normalized value, a missing source is allowed, and
   * duplicates are never blocked. Over-long text is cut, not refused. Returns
   * the new lead's id; a repeat of the same `intakeKey` throws P2002.
   */
  async intakeWithin(
    tx: Prisma.TransactionClient,
    input: AutomaticLeadInput,
  ): Promise<string> {
    let sourceId: string | null = null;
    if (input.sourceId !== null) {
      const chosen = await this.sources.lockForUse(
        tx,
        input.companyId,
        input.sourceId,
      );
      if (chosen?.isActive) sourceId = input.sourceId;
    }
    if (sourceId === null) {
      sourceId = await this.sources.lockActiveMetaSource(tx, input.companyId);
    }

    const name = input.name
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, LEAD_NAME_MAX_LENGTH);
    const email = this.automaticEmail(input.email);
    const phone = this.automaticPhone(input.phone);
    const companyName = cutOrNull(input.companyName, ACCOUNT_NAME_MAX_LENGTH);
    const answers = toIntakeAnswers(input.answers);
    const created = await tx.lead.create({
      data: {
        companyId: input.companyId,
        ownerId: input.ownerId,
        createdById: null,
        intakeKey: input.intakeKey,
        sourceId,
        name: name === '' ? 'Lead' : name,
        companyName,
        normalizedCompanyName: this.companyKey(companyName),
        jobTitle: cutOrNull(input.jobTitle, CONTACT_JOB_TITLE_MAX_LENGTH),
        email: email.email,
        normalizedEmail: email.normalizedEmail,
        normalizedDomain: email.normalizedDomain,
        phone: phone.phone,
        normalizedPhone: phone.normalizedPhone,
        requirement: cutOrNull(input.requirement, LEAD_REQUIREMENT_MAX_LENGTH),
        intakeAnswers: answers.length === 0 ? Prisma.DbNull : answers,
        status: 'NEW',
        assignPendingSince: input.assignPending ? new Date() : null,
      },
      select: { id: true },
    });
    await this.audit.record(tx, { companyId: input.companyId, id: null }, [
      {
        action: 'lead.created',
        entityId: created.id,
        after: {
          ownerId: input.ownerId,
          via: input.audit.via,
          metaFormId: input.audit.metaFormId,
          metaEventId: input.audit.metaEventId,
          assignPending: input.assignPending,
        },
      },
    ]);
    this.logger.log(`[leads:intake] lead=${created.id} owner=${input.ownerId}`);
    return created.id;
  }

  /** The lead an intake key already made, for a repeat of the same Meta lead. */
  async idByIntakeKey(
    tx: Pick<Prisma.TransactionClient, 'lead'>,
    companyId: string,
    intakeKey: string,
  ): Promise<string | null> {
    const row = await tx.lead.findFirst({
      where: { companyId, intakeKey },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  /**
   * Plan 28, 5.14: the names of the leads in this list that the reader may
   * open (LEADS view and scope), in one query. An id that is not theirs is
   * simply absent; it never throws.
   */
  async visibleNames(
    user: AuthUser,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    if (ids.length === 0 || !hasPermission(user, MODULE, 'view')) {
      return new Map();
    }
    const rows = await this.prisma.lead.findMany({
      where: { ...this.scopeWhere(user), id: { in: [...ids] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  /**
   * "Keep with <owner>" (plan 28, 5.7): the holding person keeps the lead, so
   * it no longer needs assigning. Needs LEADS assign (route) and the lead in
   * scope (404 otherwise). 409 when it was not waiting.
   */
  async keepOwner(user: AuthUser, id: string): Promise<LeadDetail> {
    if (!hasPermission(user, MODULE, 'assign')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      const detail = await this.write(async (tx) => {
        await this.lockRow(tx, user, id, 'update');
        const current = await tx.lead.findFirst({
          where: { id, ...this.scopeWhere(user) },
          select: { ownerId: true, assignPendingSince: true },
        });
        if (!current) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
        if (current.assignPendingSince === null) {
          throw new ConflictException(MSG_NOT_PENDING);
        }
        await tx.lead.updateMany({
          where: { id, ...this.scopeWhere(user) },
          data: { assignPendingSince: null },
        });
        await this.audit.record(tx, user, [
          {
            action: 'lead.assignment_kept',
            entityId: id,
            after: { ownerId: current.ownerId },
          },
        ]);
        return this.loadDetail(tx, user, id);
      });
      this.logger.log(`[leads:keepOwner] actor=${user.id} lead=${id}`);
      return detail;
    } catch (error) {
      throw this.fail('keepOwner', error, MSG_SAVE_FAILED);
    }
  }

  /** Automatic leads keep an unusable email as received, with no normalized value. */
  private automaticEmail(input: string | null): EmailParts {
    const email = cutOrNull(input, 254);
    if (email === null) {
      return { email: null, normalizedEmail: null, normalizedDomain: null };
    }
    if (!isEmail(email, { allow_utf8_local_part: false })) {
      return { email, normalizedEmail: null, normalizedDomain: null };
    }
    return this.emailParts(email);
  }

  /** Valid: as received plus E.164. Invalid: as received, nothing to match on. */
  private automaticPhone(input: string | null): PhoneParts {
    const phone = cutOrNull(input, 40);
    if (phone === null) return { phone: null, normalizedPhone: null };
    const result = normalizePhone(phone);
    return {
      phone,
      normalizedPhone: result.valid ? result.e164 : null,
    };
  }

  private async insertWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: CreateLeadDto,
    ownerId: string,
    contact: EmailParts & PhoneParts,
    importJobId?: string,
  ): Promise<string> {
    if (ownerId !== user.id) {
      await this.users.lockAssignee(tx, user, ownerId, [MODULE], 'ownerId');
    }
    const source = await this.sources.lockForUse(
      tx,
      user.companyId,
      dto.sourceId,
    );
    if (!source?.isActive) throw fieldError('sourceId', MSG_BAD_SOURCE);

    const companyName = dto.companyName ?? null;
    const created = await tx.lead.create({
      data: {
        companyId: user.companyId,
        ownerId,
        createdById: user.id,
        sourceId: dto.sourceId,
        name: dto.name,
        companyName,
        normalizedCompanyName: this.companyKey(companyName),
        jobTitle: dto.jobTitle ?? null,
        email: contact.email,
        normalizedEmail: contact.normalizedEmail,
        normalizedDomain: contact.normalizedDomain,
        phone: contact.phone,
        normalizedPhone: contact.normalizedPhone,
        requirement: dto.requirement ?? null,
        status: 'NEW',
      },
      select: { id: true },
    });
    if (dto.tagIds !== undefined || dto.tagNames !== undefined) {
      await this.tags.replaceLinks(
        tx,
        user,
        { leadId: created.id },
        { tagIds: dto.tagIds, tagNames: dto.tagNames },
      );
    }
    await this.audit.record(tx, user, [
      {
        action: 'lead.created',
        entityId: created.id,
        after:
          importJobId === undefined ? { ownerId } : { ownerId, importJobId },
      },
    ]);
    return created.id;
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateLeadDto,
    version?: string,
  ): Promise<LeadDetail> {
    const tagsSent = dto.tagIds !== undefined || dto.tagNames !== undefined;
    const sent = Object.values(dto).some((value) => value !== undefined);
    if (!sent) throw new BadRequestException(MSG_EMPTY_UPDATE);
    try {
      const result = await this.write(async (tx) => {
        // Lock order: source, then lead, then tags (plan 5.7).
        const source =
          dto.sourceId === undefined
            ? undefined
            : await this.sources.lockForUse(tx, user.companyId, dto.sourceId);
        const locked = await this.lockRow(tx, user, id, 'update');
        if (locked.archivedAt !== null) {
          throw new ConflictException(MSG_ARCHIVED_READONLY);
        }
        if (locked.status === 'CONVERTED') {
          throw new ConflictException(MSG_LEAD_CONVERTED);
        }
        const before = await tx.lead.findFirst({
          where: { id, ...this.scopeWhere(user) },
          include: LIST_INCLUDE,
        });
        if (!before) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
        if (
          version !== undefined &&
          version !== `"${before.updatedAt.toISOString()}"`
        ) {
          throw new PreconditionFailedException(
            'This lead was changed by someone else, so nothing was changed.',
          );
        }

        // An inactive source is accepted only when it is already this lead's.
        if (
          dto.sourceId !== undefined &&
          (!source || (!source.isActive && before.sourceId !== dto.sourceId))
        ) {
          throw fieldError('sourceId', MSG_BAD_SOURCE);
        }

        const data: Prisma.LeadUncheckedUpdateManyInput = {};
        const changes: string[] = [];

        if (dto.name !== undefined) {
          data.name = dto.name;
          changes.push('name');
        }
        if (dto.sourceId !== undefined) {
          data.sourceId = dto.sourceId;
          changes.push('sourceId');
        }
        if (dto.jobTitle !== undefined) {
          data.jobTitle = dto.jobTitle;
          changes.push('jobTitle');
        }
        if (dto.requirement !== undefined) {
          data.requirement = dto.requirement;
          changes.push('requirement');
        }
        if (dto.companyName !== undefined) {
          data.companyName = dto.companyName;
          data.normalizedCompanyName = this.companyKey(dto.companyName);
          changes.push('companyName');
        }
        if (dto.email !== undefined || dto.phone !== undefined) {
          // Checked only when the request touches them, so an automatic lead
          // with neither can still change status.
          const email = dto.email !== undefined ? dto.email : before.email;
          const phone = dto.phone !== undefined ? dto.phone : before.phone;
          if (email === null && phone === null) {
            throw fieldError('phone', MSG_NEEDS_CONTACT);
          }
        }
        if (dto.email !== undefined) {
          Object.assign(data, this.emailParts(dto.email));
          changes.push('email');
        }
        if (dto.phone !== undefined) {
          Object.assign(data, this.phoneParts(dto.phone));
          changes.push('phone');
        }
        const statusChange = resolveStatus(before, {
          status: dto.status,
          unqualifiedReason: dto.unqualifiedReason,
          unqualifiedNote: dto.unqualifiedNote,
        });
        Object.assign(data, statusChange);
        changes.push(...Object.keys(statusChange));

        // Guarded write, always run (also keeps the row locked for tag-only edits).
        const written = await tx.lead.updateMany({
          where: {
            id,
            ...this.scopeWhere(user),
            archivedAt: null,
            status: { not: 'CONVERTED' },
          },
          data: {
            ...data,
            updatedAt: new Date(
              Math.max(Date.now(), before.updatedAt.getTime() + 1),
            ),
          },
        });
        if (written.count === 0) {
          const now = await tx.lead.findFirst({
            where: { id, ...this.scopeWhere(user) },
            select: { archivedAt: true, status: true },
          });
          if (!now) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
          if (now.archivedAt !== null) {
            throw new ConflictException(MSG_ARCHIVED_READONLY);
          }
          throw new ConflictException(
            now.status === 'CONVERTED' ? MSG_LEAD_CONVERTED : MSG_CHANGED,
          );
        }
        // Same transaction, under the lead's row lock: the plan starts or
        // stops with the status. `before` was read after the lock, so a
        // second request for the same change finds it already made.
        if (statusChange.status !== undefined) {
          const effect = await this.plan.onStatusChange(tx, user, {
            leadId: id,
            ownerId: before.ownerId,
            from: before.status,
            to: statusChange.status,
          });
          await this.saveFollowUpEffect(tx, user.companyId, id, effect);
        }
        if (tagsSent) {
          await this.tags.replaceLinks(
            tx,
            user,
            { leadId: id },
            { tagIds: dto.tagIds, tagNames: dto.tagNames },
          );
          changes.push('tags');
        }

        const detail = await this.loadDetail(tx, user, id);
        const tagChange = tagsSent
          ? diffTagsById(
              before.tags.map(({ tag }) => tag),
              detail.tags,
            )
          : null;
        const auditChange = diffFields(
          UPDATE_FIELDS,
          { ...before, tags: tagChange?.before },
          { ...data, tags: tagChange?.after },
        );
        if (auditChange) {
          await this.audit.record(tx, user, [
            { action: 'lead.updated', entityId: id, ...auditChange },
          ]);
        }
        return { detail, changes };
      });
      this.logger.log(
        `[leads:update] actor=${user.id} lead=${id} changes=${result.changes.join(',')}`,
      );
      return result.detail;
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  archive(user: AuthUser, id: string): Promise<LeadDetail> {
    return this.setArchived(user, id, true);
  }

  unarchive(user: AuthUser, id: string): Promise<LeadDetail> {
    return this.setArchived(user, id, false);
  }

  // --- helpers ---------------------------------------------------------------

  private async setArchived(
    user: AuthUser,
    id: string,
    archive: boolean,
  ): Promise<LeadDetail> {
    const method = archive ? 'archive' : 'unarchive';
    try {
      const detail = await this.write(async (tx) => {
        await this.lockRow(tx, user, id, 'update');
        const result = await tx.lead.updateMany({
          where: {
            id,
            ...this.scopeWhere(user),
            archivedAt: archive ? null : { not: null },
          },
          data: { archivedAt: archive ? new Date() : null },
        });
        if (result.count === 0) {
          throw new ConflictException(
            archive ? MSG_ALREADY_ARCHIVED : MSG_NOT_ARCHIVED,
          );
        }
        await this.audit.record(tx, user, [
          {
            action: archive ? 'lead.archived' : 'lead.unarchived',
            entityId: id,
          },
        ]);
        if (archive) {
          // Its automatic steps stop; unarchiving does not restart them.
          const effect = await this.plan.stop(tx, user, id, 'ARCHIVED');
          await this.saveFollowUpEffect(tx, user.companyId, id, effect);
        }
        return this.loadDetail(tx, user, id);
      });
      this.logger.log(
        `[leads:${method}] actor=${user.id} lead=${id} changes=archivedAt`,
      );
      return detail;
    } catch (error) {
      throw this.fail(method, error, MSG_SAVE_FAILED);
    }
  }

  /** One transaction; once more after a deadlock, then the caller maps it to 409. */
  private async write<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    }
  }

  /**
   * Locks the lead row inside the user's company and scope. `update` is for
   * writes to the lead (FOR UPDATE); `change` is for things that hang on it
   * (FOR NO KEY UPDATE). 404 when missing or out of scope, the same for both.
   */
  private async lockRow(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    mode: LockMode,
  ): Promise<LockedLead> {
    const owners = scopeUserIds(user, MODULE);
    if (owners?.length === 0) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
    const scope =
      owners === null
        ? Prisma.empty
        : Prisma.sql`AND "ownerId" IN (${Prisma.join(owners.map((owner) => Prisma.sql`${owner}::uuid`))})`;
    const lock =
      mode === 'update'
        ? Prisma.sql`FOR UPDATE`
        : Prisma.sql`FOR NO KEY UPDATE`;
    const [row] = await tx.$queryRaw<LockedLead[]>`
      SELECT "archivedAt", "status"::text AS "status" FROM "Lead"
      WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
        ${scope} ${lock}`;
    if (!row) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
    return row;
  }

  private scopeWhere(user: AuthUser): Prisma.LeadWhereInput {
    return {
      companyId: user.companyId,
      ...ownerScope(user, MODULE, 'ownerId'),
    };
  }

  private followUpFilter(
    kind: LeadFollowUpFilter,
    now: Date,
    tomorrow: Date,
  ): Prisma.LeadWhereInput {
    switch (kind) {
      case 'OVERDUE':
        return { nextFollowUpAt: { lt: now } };
      case 'TODAY':
        return { nextFollowUpAt: { gte: now, lt: tomorrow } };
      case 'UPCOMING':
        return { nextFollowUpAt: { gte: tomorrow } };
      case 'NONE':
        return { nextFollowUpAt: null };
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }

  /** Every word must match the name, company name or email; phone-like text matches the number. */
  private searchClauses(search: string): Prisma.LeadWhereInput[] {
    const digits = phoneSearchDigits(search);
    if (digits !== null) {
      return [
        {
          OR: [
            { normalizedPhone: { contains: digits } },
            // An unusable number is kept as received and has no normalized form.
            { phone: { contains: search.trim() } },
          ],
        },
      ];
    }
    return search
      .split(/\s+/)
      .filter((word) => word !== '')
      .slice(0, CONTACT_SEARCH_MAX_WORDS)
      .map((word) => ({
        OR: [
          { name: { contains: word, mode: 'insensitive' } },
          { companyName: { contains: word, mode: 'insensitive' } },
          { email: { contains: word, mode: 'insensitive' } },
        ],
      }));
  }

  private async leadDuplicates(
    user: AuthUser,
    input: {
      email: string | null;
      phone: string | null;
      companyKey: string;
      domain: string | null;
      excludeId: string | undefined;
    },
  ): Promise<LeadCheckPart> {
    const or: Prisma.LeadWhereInput[] = [];
    if (input.email !== null) or.push({ normalizedEmail: input.email });
    if (input.phone !== null) or.push({ normalizedPhone: input.phone });
    if (input.companyKey !== '') {
      or.push({ normalizedCompanyName: input.companyKey });
    }
    if (input.domain !== null) or.push({ normalizedDomain: input.domain });
    if (or.length === 0) return { matches: [], hiddenCount: 0 };

    const base: Prisma.LeadWhereInput = {
      companyId: user.companyId,
      ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
      OR: or,
    };
    const visibleIds = scopeUserIds(user, MODULE);
    const [rows, hiddenCount] = await Promise.all([
      this.prisma.lead.findMany({
        where: { ...base, ...ownerScope(user, MODULE, 'ownerId') },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: LEAD_DUPLICATES_MAX,
        include: { owner: { select: USER_REF_SELECT } },
      }),
      visibleIds === null
        ? Promise.resolve(0)
        : this.prisma.lead.count({
            where: { ...base, ownerId: { notIn: visibleIds } },
          }),
    ]);
    const matches: LeadDuplicateMatch[] = rows.map((row) => {
      const reasons: LeadDuplicateReason[] = [];
      if (input.email !== null && row.normalizedEmail === input.email) {
        reasons.push('EMAIL');
      }
      if (input.phone !== null && row.normalizedPhone === input.phone) {
        reasons.push('PHONE');
      }
      if (
        input.companyKey !== '' &&
        row.normalizedCompanyName === input.companyKey
      ) {
        reasons.push('COMPANY_NAME');
      }
      if (input.domain !== null && row.normalizedDomain === input.domain) {
        reasons.push('DOMAIN');
      }
      return {
        entity: 'LEAD',
        id: row.id,
        name: row.name,
        detail: row.companyName,
        leadStatus: row.status,
        archived: row.archivedAt !== null,
        owner: row.owner,
        reasons,
      };
    });
    return { matches, hiddenCount };
  }

  /** Domain of a valid email for matching; null for free-mail or unusable. */
  private domainOfEmail(email: string): string | null {
    const domain = normalizeDomain(email.slice(email.lastIndexOf('@') + 1));
    return domain === null ? null : uniqueDomainOf(domain);
  }

  private emailParts(input: string | null): EmailParts {
    if (input === null) {
      return { email: null, normalizedEmail: null, normalizedDomain: null };
    }
    return {
      email: input,
      normalizedEmail: input.toLowerCase(),
      normalizedDomain: this.domainOfEmail(input.toLowerCase()),
    };
  }

  /** Staff forms are strict: E.164 is stored for both the shown and the matching value. */
  private phoneParts(input: string | null): PhoneParts {
    if (input === null) return { phone: null, normalizedPhone: null };
    const result = normalizePhone(input);
    if (!result.valid) throw fieldError('phone', MSG_BAD_PHONE);
    return { phone: result.e164, normalizedPhone: result.e164 };
  }

  private contactParts(
    email: string | null | undefined,
    phone: string | null | undefined,
  ): EmailParts & PhoneParts {
    const parts = {
      ...this.emailParts(email ?? null),
      ...this.phoneParts(phone ?? null),
    };
    if (parts.email === null && parts.phone === null) {
      throw fieldError('phone', MSG_NEEDS_CONTACT);
    }
    return parts;
  }

  private companyKey(companyName: string | null): string | null {
    if (companyName === null) return null;
    const key = normalizeCompanyName(companyName);
    return key === '' ? null : key;
  }

  private providedFields(dto: CreateLeadDto): string[] {
    return Object.entries(dto)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key]) => key);
  }

  async conversionState(
    db: LeadDb,
    user: AuthUser,
    id: string,
  ): Promise<ConversionState> {
    const row = await db.lead.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { status: true, ownerId: true, archivedAt: true },
    });
    if (!row) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
    return row;
  }

  async lockForConversion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<ConversionState> {
    await this.lockRow(tx, user, id, 'update');
    return this.conversionState(tx, user, id);
  }

  async completeConversion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    result: {
      accountId: string;
      contactId: string;
      dealId?: string;
      /** True only when this conversion really created the record. */
      accountCreated: boolean;
      contactCreated: boolean;
    },
  ): Promise<void> {
    const { accountId, contactId, dealId } = result;
    const convertedAt = new Date();
    const saved = await tx.lead.updateMany({
      where: {
        id,
        ...this.scopeWhere(user),
        status: 'QUALIFIED',
        archivedAt: null,
      },
      data: {
        status: 'CONVERTED',
        convertedAt,
        convertedAccountId: accountId,
        convertedContactId: contactId,
        conversionCreatedAccount: result.accountCreated,
        conversionCreatedContact: result.contactCreated,
        // Its open follow-ups moved to the deal.
        nextFollowUpAt: null,
        // Plan 28: converting settles who has it.
        assignPendingSince: null,
        ...(dealId === undefined ? {} : { convertedDealId: dealId }),
      },
    });
    if (saved.count !== 1)
      throw new ConflictException(
        'This lead changed during conversion. Refresh and try again.',
      );
    await this.audit.record(tx, user, [
      {
        action: 'lead.converted',
        entityId: id,
        after:
          dealId === undefined
            ? { accountId, contactId }
            : { accountId, contactId, dealId },
      },
    ]);
  }

  // --- undo of a conversion (plan 11a) ---------------------------------------

  /**
   * The lead's conversion as the undo needs it, read in a second query after
   * the lock (`lockForUndo`) when there is one. Needs LEADS view and the lead
   * in scope (404 otherwise). Refuses an archived lead and a lead
   * that is not converted, or converted at another time than `expectedAt`.
   */
  private async readUndoState(
    db: Pick<Prisma.TransactionClient, 'lead'>,
    user: AuthUser,
    id: string,
    expectedAt?: Date,
  ): Promise<LeadUndoState> {
    const row = await db.lead.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: {
        status: true,
        archivedAt: true,
        convertedAt: true,
        convertedAccountId: true,
        convertedContactId: true,
        convertedDealId: true,
        conversionCreatedAccount: true,
        conversionCreatedContact: true,
      },
    });
    if (!row) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
    if (row.archivedAt !== null) {
      throw new ConflictException(MSG_UNDO_LEAD_ARCHIVED);
    }
    if (
      row.status !== 'CONVERTED' ||
      row.convertedAt === null ||
      row.convertedAccountId === null ||
      row.convertedContactId === null ||
      (expectedAt !== undefined &&
        row.convertedAt.getTime() !== expectedAt.getTime())
    ) {
      throw new ConflictException(MSG_UNDO_GONE);
    }
    return {
      convertedAt: row.convertedAt,
      accountId: row.convertedAccountId,
      contactId: row.convertedContactId,
      dealId: row.convertedDealId,
      createdAccount: row.conversionCreatedAccount,
      createdContact: row.conversionCreatedContact,
    };
  }

  /** Preview: no lock. */
  async undoPreviewState(user: AuthUser, id: string): Promise<LeadUndoState> {
    if (!hasPermission(user, MODULE, 'view')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    return this.readUndoState(this.prisma, user, id);
  }

  async lockForUndo(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    expectedAt: Date,
  ): Promise<LeadUndoState> {
    if (!hasPermission(user, MODULE, 'view')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    await this.lockRow(tx, user, id, 'update');
    return this.readUndoState(tx, user, id, expectedAt);
  }

  /** Back to Qualified, clearing the conversion. Exactly one row, or 409. */
  async completeUndo(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    convertedAt: Date,
  ): Promise<void> {
    const saved = await tx.lead.updateMany({
      where: {
        id,
        ...this.scopeWhere(user),
        status: 'CONVERTED',
        convertedAt,
        archivedAt: null,
      },
      data: {
        status: 'QUALIFIED',
        convertedAt: null,
        convertedAccountId: null,
        convertedContactId: null,
        convertedDealId: null,
        conversionCreatedAccount: false,
        conversionCreatedContact: false,
        updatedAt: new Date(),
      },
    });
    if (saved.count !== 1) throw new ConflictException(MSG_UNDO_GONE);
  }

  async recordUndone(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    before: { accountId: string; contactId: string; dealId: string | null },
    deleted: UndoKind[],
  ): Promise<void> {
    await this.audit.record(tx, user, [
      {
        action: 'lead.conversion_undone',
        entityId: id,
        before:
          before.dealId === null
            ? { accountId: before.accountId, contactId: before.contactId }
            : {
                accountId: before.accountId,
                contactId: before.contactId,
                dealId: before.dealId,
              },
        after: { deleted },
      },
    ]);
  }

  async listConversions(
    user: AuthUser,
    target:
      | { convertedAccountId: string }
      | { convertedContactId: string }
      | { convertedDealId: string },
    page: number,
    limit: number,
  ): Promise<Paginated<{ id: string; name: string }>> {
    const where = {
      ...this.scopeWhere(user),
      ...target,
      status: 'CONVERTED' as const,
    };
    const [items, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ convertedAt: 'desc' }, { id: 'asc' }],
        select: { id: true, name: true },
      }),
      this.prisma.lead.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  private async loadDetail(
    db: LeadDb,
    user: AuthUser,
    id: string,
  ): Promise<LeadDetail> {
    const record = await db.lead.findFirst({
      where: { id, ...this.scopeWhere(user) },
      include: DETAIL_INCLUDE,
    });
    if (!record) throw new NotFoundException(MSG_LEAD_NOT_FOUND);
    const conversion = record.convertedAt
      ? {
          at: record.convertedAt.toISOString(),
          account: record.convertedAccountId
            ? await this.accounts.conversionRef(
                db,
                user,
                record.convertedAccountId,
              )
            : null,
          contact: record.convertedContactId
            ? await this.contacts.conversionRef(
                db,
                user,
                record.convertedContactId,
              )
            : null,
          deal: record.convertedDealId
            ? await this.deals.conversionRef(db, user, record.convertedDealId)
            : null,
        }
      : null;
    return { ...this.toDetail(user, record), conversion };
  }

  private toListItem(user: AuthUser, record: ListRecord): LeadListItem {
    const archived = record.archivedAt !== null;
    const canDelete = hasPermission(user, MODULE, 'delete');
    return {
      id: record.id,
      name: record.name,
      companyName: record.companyName,
      jobTitle: record.jobTitle,
      email: record.email,
      phone: record.phone,
      status: record.status,
      source: record.source,
      owner: record.owner,
      tags: record.tags.map((row) => toTagRef(row.tag)),
      archivedAt: record.archivedAt?.toISOString() ?? null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      nextFollowUpAt: record.nextFollowUpAt?.toISOString() ?? null,
      needsAssigning: record.assignPendingSince !== null,
      actions: {
        edit:
          hasPermission(user, MODULE, 'edit') &&
          !archived &&
          record.status !== 'CONVERTED',
        reassign:
          hasPermission(user, MODULE, 'assign') &&
          (scopeUserIds(user, MODULE)?.length ?? 2) > 1,
        archive: canDelete && !archived,
        unarchive: canDelete && archived,
      },
    };
  }

  private toDetail(
    user: AuthUser,
    record: DetailRecord,
  ): Omit<LeadDetail, 'conversion'> {
    const item = this.toListItem(user, record);
    return {
      ...item,
      requirement: record.requirement,
      assignPendingSince: record.assignPendingSince?.toISOString() ?? null,
      intakeAnswers: readIntakeAnswers(record.intakeAnswers),
      phoneE164: record.normalizedPhone,
      unqualifiedReason: record.unqualifiedReason,
      unqualifiedNote: record.unqualifiedNote,
      createdBy: record.createdBy,
      actions: {
        ...item.actions,
        addNote:
          item.actions.edit && hasPermission(user, ACTIVITIES_MODULE, 'create'),
        undoConversion:
          hasPermission(user, MODULE, 'configure') &&
          record.status === 'CONVERTED' &&
          record.archivedAt === null,
        keepOwner:
          record.assignPendingSince !== null &&
          hasPermission(user, MODULE, 'assign'),
      },
    };
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      this.logger.warn(
        `[leads:${method}] unique conflict on ${p2002Targets(error).join(',') || 'unknown'}`,
      );
      return new ConflictException(fallbackMessage);
    }
    if (hasCode(error, 'P2003') || isDeadlock(error)) {
      return new ConflictException(MSG_CHANGED);
    }
    this.logger.error(`[leads:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
