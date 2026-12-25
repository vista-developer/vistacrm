import { PERSON_REF_SELECT } from '../common/person-ref';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { ActivitiesService } from '../activities/activities.service';
import {
  homeOf,
  moduleOf,
  type RecordHome as ActivityHome,
} from '../common/authorization/record-links';
import { diffFields } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import {
  AUDIT_FIELD_ALLOW_LIST,
  type FollowUpVia,
  type Via,
} from '../audit/audit.types';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import {
  companyClock,
  companyDay,
  startOfNextDay,
} from '../common/company-time';
import { DEFAULT_TX_OPTIONS, type ReassignEntity } from '../common/constants';
import {
  hasCode,
  isDeadlock,
  isForeignKeyViolation,
} from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import type { RecordAccess } from '../common/types/record-access';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import {
  allDayInstant,
  canStartOn,
  dayOf,
  shownDates,
} from '../follow-up-plan/follow-up-plan';
import { FollowUpPlanService } from '../follow-up-plan/follow-up-plan.service';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import {
  classifySkipped,
  type MovedRecord,
  type OwnedRecords,
  type RecordMove,
  type RecordOwner,
} from '../ownership/ownership.types';
import { sortInWords } from '../common/export/export-about';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import type { ExportFollowUpsDto } from './dto/export-follow-ups.dto';
import {
  describeFollowUpFilters,
  FOLLOW_UP_EXPORT_SPEC,
  FOLLOW_UP_FILTER_DEFAULTS,
} from './follow-up-export.columns';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { UsersService } from '../users/users.service';
import type { AssigneeOption } from '../users/users.types';
import type {
  CompleteFollowUpDto,
  CreateFollowUpDto,
  FollowUpAssigneesDto,
  FollowUpSort,
  FollowUpStatusChange,
  ListFollowUpsDto,
  NextFollowUpDto,
  RecordFollowUpsDto,
  UpdateFollowUpDto,
} from './dto/follow-up-fields.dto';
import {
  MSG_NEEDS_DATE,
  resolveDue,
  titleFailure,
  type Due,
} from './follow-up-due';
import {
  canSeeFollowUp,
  followUpActions,
  listScope,
  loggedEntry,
  recordVisible,
  searchWhere,
  type SearchScopes,
} from './follow-up-access';
import {
  DUE_LATE,
  DUE_TODAY,
  dueRange,
  dueWhere,
  viewWhere,
} from './follow-up-due-filter';
import {
  assigneeRows,
  type AssigneeRow,
  type StaffCounts,
} from './follow-up-by-owner';
import type {
  CompleteResult,
  FollowUpDueCounts,
  FollowUpItem,
  RecordFollowUps,
} from './follow-ups.types';

const TASKS = PermissionModule.TASKS;

export const MSG_FOLLOW_UP_NOT_FOUND = 'Follow-up not found';
const MSG_CHANGED = 'This follow-up was just changed. Reload and try again';
const MSG_RECORD_READ_ONLY =
  'This record is archived or converted, so its follow-ups cannot be changed';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_OUTCOME_NOT_ALLOWED =
  'An outcome is only for a call, message, email or meeting on a lead';
const MSG_LOAD_FAILED = 'Failed to load follow-ups';
const MSG_SAVE_FAILED = 'Failed to save follow-up';

const USER_REF_SELECT = { id: true, name: true, isActive: true } as const;

const ROW_SELECT = {
  id: true,
  type: true,
  title: true,
  dueAt: true,
  allDay: true,
  status: true,
  outcome: true,
  assigneeId: true,
  createdById: true,
  closedAt: true,
  closedById: true,
  leadId: true,
  accountId: true,
  contactId: true,
  dealId: true,
  planId: true,
  planStep: true,
  createdAt: true,
  assignee: { select: PERSON_REF_SELECT },
  createdBy: { select: USER_REF_SELECT },
  closedBy: { select: USER_REF_SELECT },
  lead: {
    select: { name: true, ownerId: true, archivedAt: true, status: true },
  },
  account: { select: { name: true, ownerId: true, archivedAt: true } },
  contact: {
    select: {
      firstName: true,
      lastName: true,
      ownerId: true,
      archivedAt: true,
    },
  },
  deal: { select: { title: true, ownerId: true, archivedAt: true } },
} satisfies Prisma.FollowUpSelect;

type Row = Prisma.FollowUpGetPayload<{ select: typeof ROW_SELECT }>;
type ReadDb = Pick<Prisma.TransactionClient, 'followUp'>;

type RecordInfo = {
  entity: ReassignEntity;
  id: string;
  name: string;
  ownerId: string;
  readOnly: boolean;
};

type LiveStep = {
  id: string;
  planId: string | null;
  planStep: number | null;
  status: 'OPEN' | 'WAITING';
  type: Row['type'];
  title: string | null;
  dueAt: Date;
  daysOff: number[];
};

type Link = Pick<
  Prisma.FollowUpUncheckedCreateInput,
  'leadId' | 'accountId' | 'contactId' | 'dealId'
>;

function fullName(firstName: string, lastName: string | null): string {
  return lastName ? `${firstName} ${lastName}` : firstName;
}

/** The one record a row hangs on, from the relations the row was loaded with. */
function recordOf(row: Row): RecordInfo {
  if (row.leadId !== null && row.lead !== null) {
    return {
      entity: 'LEADS',
      id: row.leadId,
      name: row.lead.name,
      ownerId: row.lead.ownerId,
      readOnly: row.lead.archivedAt !== null || row.lead.status === 'CONVERTED',
    };
  }
  if (row.dealId !== null && row.deal !== null) {
    return {
      entity: 'DEALS',
      id: row.dealId,
      name: row.deal.title,
      ownerId: row.deal.ownerId,
      readOnly: row.deal.archivedAt !== null,
    };
  }
  if (row.contactId !== null && row.contact !== null) {
    return {
      entity: 'CONTACTS',
      id: row.contactId,
      name: fullName(row.contact.firstName, row.contact.lastName),
      ownerId: row.contact.ownerId,
      readOnly: row.contact.archivedAt !== null,
    };
  }
  if (row.accountId !== null && row.account !== null) {
    return {
      entity: 'ACCOUNTS',
      id: row.accountId,
      name: row.account.name,
      ownerId: row.account.ownerId,
      readOnly: row.account.archivedAt !== null,
    };
  }
  throw new Error('Follow-up has no record');
}

function linkData(entity: ReassignEntity, id: string): Link {
  switch (entity) {
    case 'LEADS':
      return { leadId: id };
    case 'ACCOUNTS':
      return { accountId: id };
    case 'CONTACTS':
      return { contactId: id };
    case 'DEALS':
      return { dealId: id };
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

/** Follow-ups on the record itself. */
function ownBranch(
  entity: ReassignEntity,
  id: string,
): Prisma.FollowUpWhereInput {
  return linkData(entity, id);
}

const SORT_MAP: Record<FollowUpSort, Prisma.FollowUpOrderByWithRelationInput> =
  {
    dueAt: { dueAt: 'asc' },
    '-dueAt': { dueAt: 'desc' },
    closedAt: { closedAt: { sort: 'asc', nulls: 'last' } },
    '-closedAt': { closedAt: { sort: 'desc', nulls: 'last' } },
  };

function viaOf(via: Via): FollowUpVia {
  switch (via) {
    case 'DIRECT':
      return 'DIRECT';
    case 'HANDOVER':
      return 'HANDOVER';
    case 'COMPANY':
      return 'RECORD';
    default: {
      const unreachable: never = via;
      return unreachable;
    }
  }
}

/** Listed in `/follow-ups` only while the record it hangs on is not archived. */
const RECORD_NOT_ARCHIVED: Prisma.FollowUpWhereInput = {
  AND: [
    { OR: [{ leadId: null }, { lead: { is: { archivedAt: null } } }] },
    { OR: [{ accountId: null }, { account: { is: { archivedAt: null } } }] },
    { OR: [{ contactId: null }, { contact: { is: { archivedAt: null } } }] },
    { OR: [{ dealId: null }, { deal: { is: { archivedAt: null } } }] },
  ],
};

const UPDATE_FIELDS = AUDIT_FIELD_ALLOW_LIST['followup.updated'] ?? [];

type NewestPlan = {
  rows: Row[];
  running: boolean;
  /** The last step is done: the plan is over. Earlier ones may have been cancelled. */
  complete: boolean;
};

/**
 * Follow-ups on leads, companies, contacts and deals (plan 15). A follow-up
 * belongs to a person; its record is reached only through that module's
 * `RecordAccess` and `viewWhere`. This service reads and writes the FollowUp
 * table and nothing else of the records. Automatic steps are written by
 * `FollowUpPlanService`. Titles never enter an audit row or a log.
 */
@Injectable()
export class FollowUpsService implements OwnedRecords {
  private readonly logger = new Logger(FollowUpsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly leads: LeadsService,
    private readonly accounts: AccountsService,
    private readonly contacts: ContactsService,
    private readonly deals: DealsService,
    private readonly activities: ActivitiesService,
    private readonly plan: FollowUpPlanService,
    private readonly settings: SettingsService,
  ) {}

  // --- reads -------------------------------------------------------------------

  /** The list's scope, view, filters and search: one code path for the list and its export. */
  private listWhere(
    user: AuthUser,
    query: ListFollowUpsDto,
  ): Prisma.FollowUpWhereInput {
    const tomorrow = startOfNextDay(new Date(), user.company.timezone);
    const and: Prisma.FollowUpWhereInput[] = [
      listScope(user),
      RECORD_NOT_ARCHIVED,
    ];
    if (query.due !== undefined) {
      // `due` decides the rows (open, late or due today); `view` is not used.
      and.push(...dueWhere(query.due, new Date(), tomorrow));
    } else {
      and.push(viewWhere(query.view, tomorrow));
    }
    const range = dueRange(query, user.company.timezone);
    if (range !== null) and.push(range);
    if (query.types?.length) and.push({ type: { in: query.types } });
    if (query.assigneeIds?.length) {
      and.push({ assigneeId: { in: query.assigneeIds } });
    }
    if (query.search) and.push(...searchWhere(this.scopes(user), query.search));

    return { AND: and };
  }

  /** All: the open ones first, then the most recently finished. */
  private listOrder(
    query: ListFollowUpsDto,
  ): Prisma.FollowUpOrderByWithRelationInput[] {
    return [
      ...(query.due === undefined && query.view === 'ALL'
        ? [{ closedAt: { sort: 'desc', nulls: 'first' } } as const]
        : []),
      SORT_MAP[query.sort],
      { id: 'asc' },
    ];
  }

  async list(
    user: AuthUser,
    query: ListFollowUpsDto,
  ): Promise<Paginated<FollowUpItem>> {
    try {
      const where = this.listWhere(user, query);
      const [total, rows] = await Promise.all([
        this.prisma.followUp.count({ where }),
        this.prisma.followUp.findMany({
          where,
          orderBy: this.listOrder(query),
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: ROW_SELECT,
        }),
      ]);
      return {
        items: await this.toItems(this.prisma, user, rows),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  // --- export (plan 27, B2) ---------------------------------------------------

  async exportCount(
    user: AuthUser,
    query: ExportFollowUpsDto,
  ): Promise<ExportCount> {
    assertCanExport(user, TASKS);
    const where = this.listWhere(user, query);
    return countExport(
      { logger: this.logger },
      user,
      FOLLOW_UP_EXPORT_SPEC,
      () => this.prisma.followUp.count({ where }),
    );
  }

  async exportFile(
    user: AuthUser,
    query: ExportFollowUpsDto,
  ): Promise<ExportFile> {
    assertCanExport(user, TASKS);
    const where = this.listWhere(user, query);
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: FOLLOW_UP_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.followUp.count({ where }),
          page: async (db, skip, take) => {
            const rows = await db.followUp.findMany({
              where,
              orderBy: this.listOrder(query),
              skip,
              take,
              select: ROW_SELECT,
            });
            return this.toItems(db, user, rows);
          },
        },
        describeFilters: () =>
          describeFollowUpFilters(query, {
            users: (ids) => this.users.namesByIds(user, TASKS, ids),
          }),
        search: query.search ?? null,
        sortedBy: sortInWords(query.sort),
        filterDefaults: FOLLOW_UP_FILTER_DEFAULTS,
      },
    );
  }

  /**
   * The dashboard's follow-up figures (plan 26): open follow-ups in the
   * reader's TASKS scope whose record is not archived, the list's `DUE` view
   * (`dueAt < tomorrow`) split at this moment: `late + dueToday` equals that
   * view's total. `assigneeId` only narrows (My work).
   */
  async dueCounts(
    user: AuthUser,
    input: { assigneeId?: string },
  ): Promise<FollowUpDueCounts> {
    try {
      const now = new Date();
      const tomorrow = startOfNextDay(now, user.company.timezone);
      const base: Prisma.FollowUpWhereInput[] = [
        listScope(user),
        RECORD_NOT_ARCHIVED,
        { status: 'OPEN' },
        ...(input.assigneeId === undefined
          ? []
          : [{ assigneeId: input.assigneeId }]),
      ];
      const [late, dueToday] = await Promise.all([
        this.prisma.followUp.count({
          where: { AND: [...base, DUE_LATE(now)] },
        }),
        this.prisma.followUp.count({
          where: { AND: [...base, DUE_TODAY(now, tomorrow)] },
        }),
      ]);
      return { late, dueToday };
    } catch (error) {
      throw this.fail('dueCounts', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Follow-ups due in a range per assignee for the dashboard (plan 26 A2.12):
   * the list's scope, archived-record rule, view and due fragments and the
   * `dueFrom`/`dueTo` range, so each figure equals its list link's total.
   * `open` = `due=OPEN`, `late` = `due=LATE`, `done` = `view=DONE`;
   * `due` = open + done = `view=ALL`. The caller decides who may see it
   * (Team or Company reach).
   */
  async countByAssignee(
    user: AuthUser,
    range: { from: string; to: string },
  ): Promise<{ rows: AssigneeRow[]; totals: StaffCounts }> {
    try {
      const now = new Date();
      const tomorrow = startOfNextDay(now, user.company.timezone);
      const inRange = dueRange(
        { dueFrom: range.from, dueTo: range.to },
        user.company.timezone,
      );
      const base: Prisma.FollowUpWhereInput[] = [
        listScope(user),
        RECORD_NOT_ARCHIVED,
        ...(inRange === null ? [] : [inRange]),
      ];
      const countBy = async (
        extra: Prisma.FollowUpWhereInput[],
      ): Promise<Map<string, number>> => {
        const groups = await this.prisma.followUp.groupBy({
          by: ['assigneeId'],
          where: { AND: [...base, ...extra] },
          _count: { _all: true },
        });
        return new Map(
          groups.map((group) => [group.assigneeId, group._count._all]),
        );
      };
      const [open, done, late] = await Promise.all([
        countBy(dueWhere('OPEN', now, tomorrow)),
        countBy([viewWhere('DONE', tomorrow)]),
        countBy(dueWhere('LATE', now, tomorrow)),
      ]);
      const ids = [...new Set([...open.keys(), ...done.keys()])];
      const people =
        ids.length === 0
          ? []
          : await this.prisma.user.findMany({
              where: { companyId: user.companyId, id: { in: ids } },
              select: { id: true, name: true, isActive: true },
            });
      return assigneeRows(
        open,
        done,
        late,
        new Map(
          people.map((person) => [
            person.id,
            { id: person.id, name: person.name, active: person.isActive },
          ]),
        ),
      );
    } catch (error) {
      throw this.fail('countByAssignee', error, MSG_LOAD_FAILED);
    }
  }

  async forRecord(
    user: AuthUser,
    query: RecordFollowUpsDto,
  ): Promise<RecordFollowUps> {
    try {
      let leadView: { readOnly: boolean; status: string } | null = null;
      let newest: NewestPlan | null = null;
      if (query.entity === 'LEADS') {
        leadView = await this.leads.assertCanView(user, query.recordId);
        newest = await this.newestPlan(
          this.prisma,
          user,
          query.recordId,
          leadView,
        );
      } else {
        await this.access(query.entity).assertCanView(user, query.recordId);
      }
      const shownPlanId =
        newest !== null && (newest.running || newest.complete)
          ? (newest.rows[0]?.planId ?? null)
          : null;

      const and: Prisma.FollowUpWhereInput[] = [
        { companyId: user.companyId },
        { OR: this.recordBranches(user, query.entity, query.recordId) },
      ];
      if (query.status === 'OPEN') {
        and.push({ status: 'OPEN', planId: null });
      } else {
        and.push({
          OR: [{ status: 'DONE' }, { status: 'CANCELLED', planId: null }],
        });
        if (shownPlanId !== null) {
          and.push({
            OR: [{ planId: null }, { planId: { not: shownPlanId } }],
          });
        }
      }
      const where: Prisma.FollowUpWhereInput = { AND: and };
      const [total, rows] = await Promise.all([
        this.prisma.followUp.count({ where }),
        this.prisma.followUp.findMany({
          where,
          orderBy:
            query.status === 'OPEN'
              ? [{ dueAt: 'asc' }, { id: 'asc' }]
              : [{ closedAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: ROW_SELECT,
        }),
      ]);
      const items = await this.toItems(this.prisma, user, rows);
      return {
        items,
        total,
        page: query.page,
        limit: query.limit,
        plan:
          newest === null || leadView === null
            ? null
            : await this.planBlock(
                user,
                query.recordId,
                leadView,
                newest,
                shownPlanId !== null,
              ),
      };
    } catch (error) {
      throw this.fail('forRecord', error, MSG_LOAD_FAILED);
    }
  }

  async assigneeOptions(
    user: AuthUser,
    query: FollowUpAssigneesDto,
  ): Promise<Paginated<AssigneeOption>> {
    try {
      const { ownerId } = await this.access(query.entity).assertCanView(
        user,
        query.recordId,
      );
      return await this.users.assigneeOptions(
        user,
        { modules: [TASKS], search: query.search, limit: query.limit },
        this.users.canOpenWhere(moduleOf(query.entity), ownerId),
      );
    } catch (error) {
      throw this.fail('assigneeOptions', error, MSG_LOAD_FAILED);
    }
  }

  // --- writes ------------------------------------------------------------------

  async create(user: AuthUser, dto: CreateFollowUpDto): Promise<FollowUpItem> {
    try {
      const assigneeId = dto.assigneeId ?? user.id;
      if (assigneeId !== user.id && !hasPermission(user, TASKS, 'assign')) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      this.assertTitle(dto.type, dto.title);
      const due = this.dueOf(dto, user, new Date());
      const access = this.access(dto.entity);
      const id = await this.write(async (tx) => {
        if (assigneeId !== user.id) {
          await this.users.lockAssignee(
            tx,
            user,
            assigneeId,
            [TASKS],
            'assigneeId',
          );
        }
        await access.lockForChange(tx, user, dto.recordId);
        const record = await access.lockForFollowUp(
          tx,
          user.companyId,
          dto.recordId,
        );
        if (record === null) throw new ConflictException(MSG_CHANGED);
        if (assigneeId !== user.id) {
          await this.users.assertCanOpen(
            tx,
            user.companyId,
            assigneeId,
            moduleOf(dto.entity),
            record.ownerId,
            'assigneeId',
          );
        }
        const created = await tx.followUp.create({
          data: {
            companyId: user.companyId,
            type: dto.type,
            title: dto.title ?? null,
            assigneeId,
            createdById: user.id,
            dueAt: due.dueAt,
            allDay: due.allDay,
            status: 'OPEN',
            ...linkData(dto.entity, dto.recordId),
          },
          select: { id: true },
        });
        await this.syncLeadDate(tx, user, dto.entity, dto.recordId);
        return created.id;
      });
      this.logger.log(
        `[follow-ups:create] actor=${user.id} entity=${dto.entity} record=${dto.recordId} followUp=${id} type=${dto.type}`,
      );
      return await this.itemById(user, id);
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateFollowUpDto,
  ): Promise<FollowUpItem> {
    try {
      if (!Object.values(dto).some((value) => value !== undefined)) {
        throw new BadRequestException(MSG_EMPTY_UPDATE);
      }
      if (dto.time !== undefined && dto.date === undefined) {
        throw fieldError('date', MSG_NEEDS_DATE);
      }
      const changed = await this.write(async (tx) => {
        const seen = await this.readVisible(tx, user, id);
        this.assertAssigneeInScope(user, seen);
        const record = recordOf(seen);
        const regive =
          dto.assigneeId !== undefined && dto.assigneeId !== seen.assigneeId;
        if (regive) {
          if (!hasPermission(user, TASKS, 'assign')) {
            throw new ForbiddenException(FORBIDDEN_MESSAGE);
          }
          // An automatic step always belongs to the lead's owner.
          if (seen.planId !== null) throw new ConflictException(MSG_CHANGED);
          await this.users.lockAssignee(
            tx,
            user,
            dto.assigneeId ?? '',
            [TASKS],
            'assigneeId',
          );
        }
        const locked = await this.lockRecord(tx, user, record);
        if (regive) {
          await this.users.assertCanOpen(
            tx,
            user.companyId,
            dto.assigneeId ?? '',
            moduleOf(record.entity),
            locked.ownerId,
            'assigneeId',
          );
        }
        const row = await this.lockFollowUp(tx, user, id, record);
        this.assertAssigneeInScope(user, row);

        const type = dto.type ?? row.type;
        const title = dto.title !== undefined ? dto.title : row.title;
        this.assertTitle(type, title);
        const data: Prisma.FollowUpUncheckedUpdateManyInput = {};
        if (dto.type !== undefined && dto.type !== row.type) {
          data.type = dto.type;
        }
        if (dto.title !== undefined && dto.title !== row.title) {
          data.title = dto.title;
        }
        let due: Due | null = null;
        if (dto.date !== undefined) {
          const resolved = resolveDue(
            { date: dto.date, time: dto.time ?? null },
            user.company.timezone,
            new Date(),
            { dueAt: row.dueAt, allDay: row.allDay },
          );
          if ('failure' in resolved) {
            throw fieldError(resolved.failure.field, resolved.failure.message);
          }
          if (
            resolved.dueAt.getTime() !== row.dueAt.getTime() ||
            resolved.allDay !== row.allDay
          ) {
            due = resolved;
            data.dueAt = resolved.dueAt;
            data.allDay = resolved.allDay;
          }
        }
        if (regive) data.assigneeId = dto.assigneeId;
        if (Object.keys(data).length === 0) return false;

        const written = await tx.followUp.updateMany({
          where: { id, companyId: user.companyId, status: 'OPEN' },
          data,
        });
        if (written.count !== 1) throw new ConflictException(MSG_CHANGED);
        if (due !== null && row.planId !== null) {
          await this.plan.respaceAfter(
            tx,
            user.companyId,
            row.planId,
            dayOf(due.dueAt, user.company.timezone),
            user.company.timezone,
          );
        }
        const entries = [];
        const diff = diffFields(
          UPDATE_FIELDS,
          {
            type: row.type,
            dueAt: row.dueAt.toISOString(),
            allDay: row.allDay,
          },
          {
            type: data.type,
            dueAt: due?.dueAt.toISOString(),
            allDay: due?.allDay,
          },
        );
        if (diff) {
          entries.push({
            action: 'followup.updated' as const,
            entityId: id,
            ...diff,
          });
        }
        if (regive && dto.assigneeId !== undefined) {
          entries.push({
            action: 'followup.reassigned' as const,
            entityId: id,
            before: { assigneeId: row.assigneeId },
            after: { assigneeId: dto.assigneeId, via: 'DIRECT' as const },
          });
        }
        if (entries.length > 0) await this.audit.record(tx, user, entries);
        await this.syncLeadDate(tx, user, record.entity, record.id);
        return true;
      });
      if (changed) {
        this.logger.log(`[follow-ups:update] actor=${user.id} followUp=${id}`);
      }
      return await this.itemById(user, id);
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  async complete(
    user: AuthUser,
    id: string,
    dto: CompleteFollowUpDto,
  ): Promise<CompleteResult> {
    try {
      const result = await this.write((tx) =>
        this.completeWithin(tx, user, id, dto),
      );
      this.logger.log(
        `[follow-ups:complete] actor=${user.id} followUp=${id} outcome=${dto.outcome ?? 'none'}`,
      );
      const [followUp, next] = await this.itemsByIds(user, [
        id,
        ...(result.nextId === null ? [] : [result.nextId]),
      ]);
      if (followUp === undefined) {
        throw new NotFoundException(MSG_FOLLOW_UP_NOT_FOUND);
      }
      return {
        followUp,
        next: next ?? null,
        suggestUnreachable:
          result.leadId === null
            ? false
            : await this.suggestUnreachable(user, result.leadId),
      };
    } catch (error) {
      throw this.fail('complete', error, MSG_SAVE_FAILED);
    }
  }

  private async completeWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    dto: CompleteFollowUpDto,
  ): Promise<{ nextId: string | null; leadId: string | null }> {
    const timeZone = user.company.timezone;
    const now = new Date();
    const seen = await this.readVisible(tx, user, id);
    this.assertAssigneeInScope(user, seen);
    const record = recordOf(seen);
    // A record the reader may not open stays unnamed: an outcome or a next
    // follow-up there is the same 403 whatever the record is.
    const visible = recordVisible(user, record.entity, record.ownerId);
    if (
      (dto.outcome !== undefined || dto.next !== undefined) &&
      (!visible ||
        (dto.next !== undefined &&
          !hasPermission(user, moduleOf(record.entity), 'edit')))
    ) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    if (
      dto.outcome !== undefined &&
      (record.entity !== 'LEADS' || seen.type === 'OTHER')
    ) {
      throw fieldError('outcome', MSG_OUTCOME_NOT_ALLOWED);
    }
    const next = dto.next;
    let nextDue: Due | null = null;
    if (next !== undefined) {
      if (!hasPermission(user, TASKS, 'create')) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      nextDue = this.dueOf(next, user, now);
    }
    // Lock order: the next person, then the record, then the follow-up.
    const nextAssignee =
      next === undefined ? user.id : await this.eligibleNext(tx, user, seen);

    const locked = await this.lockRecord(tx, user, record);
    const row = await this.lockFollowUp(tx, user, id, record);
    this.assertAssigneeInScope(user, row);
    const actions = followUpActions(user, {
      status: 'OPEN',
      type: row.type,
      assigneeId: row.assigneeId,
      automatic: row.planId !== null,
      record: {
        entity: record.entity,
        ownerId: locked.ownerId,
        readOnly: false,
        // Again after the lock: the record may have changed owner meanwhile.
        visible: recordVisible(user, record.entity, locked.ownerId),
      },
    });

    const closed = await tx.followUp.updateMany({
      where: { id, companyId: user.companyId, status: 'OPEN' },
      data: {
        status: 'DONE',
        outcome: dto.outcome ?? null,
        closedAt: now,
        closedById: user.id,
      },
    });
    if (closed.count !== 1) throw new ConflictException(MSG_CHANGED);

    if (dto.outcome !== undefined && record.entity === 'LEADS') {
      await this.leads.applyOutcome(
        tx,
        user,
        record.id,
        dto.outcome,
        row.planId === null,
      );
    }

    const entry = loggedEntry({
      type: row.type,
      title: row.title,
      text: dto.body ?? null,
      outcome: dto.outcome ?? null,
    });
    if (entry !== null && actions.log) {
      const home: ActivityHome = { entity: record.entity, id: record.id };
      await this.activities.addWithin(tx, user, home, {
        type: entry.type,
        subject: entry.subject,
        body: entry.body,
        ...(entry.type === 'NOTE'
          ? {}
          : {
              date: companyDay(now, timeZone),
              time: companyClock(now, timeZone),
            }),
      });
    }

    let nextId: string | null = null;
    if (row.planId !== null) {
      nextId = await this.plan.openNext(
        tx,
        user.companyId,
        row.planId,
        timeZone,
        now,
      );
    }

    if (next !== undefined && nextDue !== null) {
      await this.access(record.entity).lockForChange(tx, user, record.id);
      const step =
        record.entity === 'LEADS'
          ? await tx.followUp.findFirst({
              where: {
                companyId: user.companyId,
                leadId: record.id,
                planId: { not: null },
                status: 'OPEN',
              },
              select: { id: true, planId: true, title: true },
            })
          : null;
      if (step !== null && step.planId !== null) {
        this.assertTitle(next.type, next.title ?? step.title);
        await tx.followUp.update({
          where: { id: step.id },
          data: {
            type: next.type,
            ...(next.title === undefined || next.title === null
              ? {}
              : { title: next.title }),
            dueAt: nextDue.dueAt,
            allDay: nextDue.allDay,
          },
        });
        await this.plan.respaceAfter(
          tx,
          user.companyId,
          step.planId,
          dayOf(nextDue.dueAt, timeZone),
          timeZone,
        );
        nextId = step.id;
      } else {
        this.assertTitle(next.type, next.title);
        const person = await this.nextPerson(
          tx,
          user,
          nextAssignee,
          record,
          locked.ownerId,
        );
        const created = await tx.followUp.create({
          data: {
            companyId: user.companyId,
            type: next.type,
            title: next.title ?? null,
            assigneeId: person,
            createdById: user.id,
            dueAt: nextDue.dueAt,
            allDay: nextDue.allDay,
            status: 'OPEN',
            ...linkData(record.entity, record.id),
          },
          select: { id: true },
        });
        nextId = created.id;
      }
    }

    // The outcome may have started a plan: its first step is what comes next.
    if (nextId === null && row.planId === null && record.entity === 'LEADS') {
      const first = await tx.followUp.findFirst({
        where: {
          companyId: user.companyId,
          leadId: record.id,
          planId: { not: null },
          status: 'OPEN',
        },
        select: { id: true },
      });
      nextId = first?.id ?? null;
    }

    await this.syncLeadDate(tx, user, record.entity, record.id);
    await this.audit.record(tx, user, [
      {
        action: 'followup.completed',
        entityId: id,
        after: { outcome: dto.outcome ?? null },
      },
    ]);
    return {
      nextId,
      leadId: record.entity === 'LEADS' ? record.id : null,
    };
  }

  async setStatus(
    user: AuthUser,
    id: string,
    status: FollowUpStatusChange,
  ): Promise<FollowUpItem> {
    try {
      await this.write(async (tx) => {
        const seen = await this.readVisible(tx, user, id);
        this.assertAssigneeInScope(user, seen);
        const record = recordOf(seen);
        await this.lockRecord(tx, user, record);
        const row = await this.lockFollowUp(tx, user, id, record, null);
        this.assertAssigneeInScope(user, row);
        const now = new Date();
        if (status === 'CANCELLED') {
          if (row.status !== 'OPEN') throw new ConflictException(MSG_CHANGED);
          const written = await tx.followUp.updateMany({
            where: { id, companyId: user.companyId, status: 'OPEN' },
            data: {
              status: 'CANCELLED',
              outcome: null,
              closedAt: now,
              closedById: user.id,
            },
          });
          if (written.count !== 1) throw new ConflictException(MSG_CHANGED);
          if (row.planId !== null) {
            await this.plan.openNext(
              tx,
              user.companyId,
              row.planId,
              user.company.timezone,
              now,
            );
          }
          await this.audit.record(tx, user, [
            { action: 'followup.cancelled', entityId: id },
          ]);
        } else {
          // Reopen: only what people added, and only if it is closed.
          if (
            row.planId !== null ||
            (row.status !== 'DONE' && row.status !== 'CANCELLED')
          ) {
            throw new ConflictException(MSG_CHANGED);
          }
          const written = await tx.followUp.updateMany({
            where: {
              id,
              companyId: user.companyId,
              status: { in: ['DONE', 'CANCELLED'] },
            },
            data: {
              status: 'OPEN',
              outcome: null,
              closedAt: null,
              closedById: null,
            },
          });
          if (written.count !== 1) throw new ConflictException(MSG_CHANGED);
          await this.audit.record(tx, user, [
            { action: 'followup.reopened', entityId: id },
          ]);
        }
        await this.syncLeadDate(tx, user, record.entity, record.id);
      });
      this.logger.log(
        `[follow-ups:setStatus] actor=${user.id} followUp=${id} status=${status}`,
      );
      return await this.itemById(user, id);
    } catch (error) {
      throw this.fail('setStatus', error, MSG_SAVE_FAILED);
    }
  }

  async remove(user: AuthUser, id: string): Promise<{ id: string }> {
    try {
      await this.write(async (tx) => {
        const seen = await this.readVisible(tx, user, id);
        this.assertAssigneeInScope(user, seen);
        const record = recordOf(seen);
        // An automatic step is never deleted by hand.
        if (seen.planId !== null) throw new ConflictException(MSG_CHANGED);
        await this.lockRecord(tx, user, record);
        const row = await this.lockFollowUp(tx, user, id, record, null);
        this.assertAssigneeInScope(user, row);
        if (row.planId !== null) throw new ConflictException(MSG_CHANGED);
        const removed = await tx.followUp.deleteMany({
          where: { id, companyId: user.companyId, planId: null },
        });
        if (removed.count !== 1) throw new ConflictException(MSG_CHANGED);
        await this.audit.record(tx, user, [
          {
            action: 'followup.deleted',
            entityId: id,
            before: {
              type: row.type,
              assigneeId: row.assigneeId,
              createdById: row.createdById,
              status: row.status,
            },
          },
        ]);
        await this.syncLeadDate(tx, user, record.entity, record.id);
      });
      this.logger.log(`[follow-ups:delete] actor=${user.id} followUp=${id}`);
      return { id };
    } catch (error) {
      throw this.fail('delete', error, MSG_SAVE_FAILED);
    }
  }

  async startPlan(user: AuthUser, leadId: string): Promise<{ started: true }> {
    try {
      await this.write(async (tx) => {
        const lead = await this.leads.lockForFollowUpPlan(tx, user, leadId);
        const effect = await this.plan.startByHand(tx, user, lead);
        await this.leads.saveFollowUpEffect(tx, user.companyId, leadId, effect);
      });
      return { started: true };
    } catch (error) {
      throw this.fail('startPlan', error, MSG_SAVE_FAILED);
    }
  }

  async stopPlan(user: AuthUser, leadId: string): Promise<{ stopped: true }> {
    try {
      await this.write(async (tx) => {
        await this.leads.lockForFollowUpPlan(tx, user, leadId);
        const effect = await this.plan.stop(tx, user, leadId, 'MANUAL');
        await this.leads.saveFollowUpEffect(tx, user.companyId, leadId, effect);
      });
      return { stopped: true };
    } catch (error) {
      throw this.fail('stopPlan', error, MSG_SAVE_FAILED);
    }
  }

  // --- conversion (called by ConversionService inside its transaction) --------

  /**
   * The lead's open follow-ups added by people move to the new deal, with the
   * lead remembered so an undo can bring them back. Automatic steps are
   * cancelled first, as a safeguard. The caller holds the row locks.
   */
  async moveToDeal(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
    dealId: string,
  ): Promise<void> {
    await this.plan.stop(tx, user, leadId, 'CONVERTED');
    await tx.followUp.updateMany({
      where: {
        companyId: user.companyId,
        leadId,
        planId: null,
        status: 'OPEN',
      },
      data: { leadId: null, dealId, convertedFromLeadId: leadId },
    });
  }

  /**
   * Undo of a conversion: what came from the lead goes back to it, also if it
   * was finished since or the deal is kept. Returns the lead's next date for
   * the caller to save.
   */
  async returnToLead(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
  ): Promise<Date | null> {
    await tx.followUp.updateMany({
      where: { companyId: user.companyId, convertedFromLeadId: leadId },
      data: { leadId, dealId: null, convertedFromLeadId: null },
    });
    return this.plan.nextDue(tx, user.companyId, leadId);
  }

  // --- ownership (called by OwnershipService inside its transaction) -----------

  /**
   * Records changed owner: the previous owner's open follow-ups move to the new
   * one, other people's stay. A lead's automatic steps always go with it. Part
   * of the reassignment, so it needs no TASKS.assign. If the new owner's role
   * cannot hold follow-ups, the ones people added stay.
   */
  async followRecords(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    entity: ReassignEntity,
    moved: MovedRecord[],
    newOwnerId: string,
  ): Promise<void> {
    if (moved.length === 0) return;
    if (entity === 'LEADS') {
      await this.plan.followLead(
        tx,
        user.companyId,
        moved.map(({ id }) => id),
        newOwnerId,
      );
    }
    const eligible = await this.users.roleAllows(
      tx,
      user.companyId,
      newOwnerId,
      [TASKS],
      ['view', 'edit'],
    );
    if (!eligible) return;
    const previous = new Map(
      moved.map(({ id, fromOwnerId }) => [id, fromOwnerId]),
    );
    const rows = await tx.followUp.updateManyAndReturn({
      where: {
        companyId: user.companyId,
        planId: null,
        status: 'OPEN',
        OR: moved.map(({ id, fromOwnerId }) => ({
          ...ownBranch(entity, id),
          assigneeId: fromOwnerId,
        })),
      },
      data: { assigneeId: newOwnerId },
      select: {
        id: true,
        leadId: true,
        accountId: true,
        contactId: true,
        dealId: true,
      },
    });
    const moves = rows.flatMap((row) => {
      const home = homeOf(row);
      const from = home === null ? undefined : previous.get(home.id);
      return from === undefined ? [] : [{ id: row.id, from }];
    });
    await this.audit.record(
      tx,
      user,
      moves.map(({ id, from }) => ({
        action: 'followup.reassigned' as const,
        entityId: id,
        before: { assigneeId: from },
        after: { assigneeId: newOwnerId, via: 'RECORD' as const },
      })),
    );
    // Lead dates do not change: the due dates stay as they were.
  }

  // --- OwnedRecords (handover of a person's open follow-ups) --------------------

  async reassign(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    records: RecordOwner[],
    newOwnerId: string,
    via: Via,
  ): Promise<RecordMove> {
    const scope = listScope(user);
    const candidates = records.filter(
      (record) => record.ownerId !== newOwnerId,
    );
    const written =
      candidates.length === 0
        ? []
        : await tx.followUp.updateManyAndReturn({
            where: {
              ...scope,
              status: 'OPEN',
              planId: null,
              OR: candidates.map(({ id, ownerId }) => ({
                id,
                assigneeId: ownerId,
              })),
            },
            data: { assigneeId: newOwnerId },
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
        : await tx.followUp.findMany({
            where: { ...scope, id: { in: missed.map(({ id }) => id) } },
            select: { id: true, assigneeId: true },
          });
    await this.audit.record(
      tx,
      user,
      moved.map(({ id, fromOwnerId }) => ({
        action: 'followup.reassigned' as const,
        entityId: id,
        before: { assigneeId: fromOwnerId },
        after: { assigneeId: newOwnerId, via: viaOf(via) },
      })),
    );
    return {
      moved,
      skipped: classifySkipped(
        missed,
        visible.map(({ id, assigneeId }) => ({ id, ownerId: assigneeId })),
        newOwnerId,
      ),
    };
  }

  async ownedIds(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    ownerId: string,
    limit: number,
  ): Promise<string[]> {
    const rows = await tx.followUp.findMany({
      where: this.ownedWhere(user, ownerId),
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
    return db.followUp.count({ where: this.ownedWhere(user, ownerId) });
  }

  /** Open, added by people, assigned to the person, in the reader's TASKS scope. */
  private ownedWhere(
    user: AuthUser,
    assigneeId: string,
  ): Prisma.FollowUpWhereInput {
    return {
      ...listScope(user),
      AND: { assigneeId },
      status: 'OPEN',
      planId: null,
    };
  }

  // --- helpers -----------------------------------------------------------------

  private access(entity: ReassignEntity): RecordAccess {
    switch (entity) {
      case 'LEADS':
        return this.leads;
      case 'ACCOUNTS':
        return this.accounts;
      case 'CONTACTS':
        return this.contacts;
      case 'DEALS':
        return this.deals;
      default: {
        const unreachable: never = entity;
        return unreachable;
      }
    }
  }

  private scopes(user: AuthUser): SearchScopes {
    return {
      leads: this.leads.viewWhere(user),
      accounts: this.accounts.viewWhere(user),
      contacts: this.contacts.viewWhere(user),
      deals: this.deals.viewWhere(user),
    };
  }

  /**
   * What a record's card gathers (5.2): lead and deal, their own; contact, its
   * own and those of visible deals with this main contact; company, its own and
   * those of visible contacts and deals. Related branches carry that module's
   * own scope and exist only with view on it.
   */
  private recordBranches(
    user: AuthUser,
    entity: ReassignEntity,
    id: string,
  ): Prisma.FollowUpWhereInput[] {
    const scopes = this.scopes(user);
    const branches: Prisma.FollowUpWhereInput[] = [ownBranch(entity, id)];
    switch (entity) {
      case 'LEADS':
      case 'DEALS':
        break;
      case 'CONTACTS':
        if (scopes.deals) {
          branches.push({
            deal: { is: { AND: [scopes.deals, { primaryContactId: id }] } },
          });
        }
        break;
      case 'ACCOUNTS':
        if (scopes.contacts) {
          branches.push({
            contact: { is: { AND: [scopes.contacts, { accountId: id }] } },
          });
        }
        if (scopes.deals) {
          branches.push({
            deal: { is: { AND: [scopes.deals, { accountId: id }] } },
          });
        }
        break;
      default: {
        const unreachable: never = entity;
        return unreachable;
      }
    }
    return branches;
  }

  private assertTitle(type: string, title: string | null | undefined): void {
    const failure = titleFailure(type, title);
    if (failure !== null) throw fieldError('title', failure);
  }

  private dueOf(
    input: Pick<NextFollowUpDto, 'date' | 'time'>,
    user: AuthUser,
    now: Date,
  ): Due {
    const resolved = resolveDue(
      { date: input.date, time: input.time ?? null },
      user.company.timezone,
      now,
    );
    if ('failure' in resolved) {
      throw fieldError(resolved.failure.field, resolved.failure.message);
    }
    return resolved;
  }

  /**
   * Reads one follow-up with its record. One 404 for missing, another tenant
   * and not visible: visible when the person is in the reader's TASKS scope or
   * the record may be opened.
   */
  private async readVisible(
    db: ReadDb,
    user: AuthUser,
    id: string,
  ): Promise<Row> {
    const row = await db.followUp.findFirst({
      where: { id, companyId: user.companyId },
      select: ROW_SELECT,
    });
    if (row === null) throw new NotFoundException(MSG_FOLLOW_UP_NOT_FOUND);
    const record = recordOf(row);
    if (
      !canSeeFollowUp(user, {
        assigneeId: row.assigneeId,
        recordVisible: recordVisible(user, record.entity, record.ownerId),
      })
    ) {
      throw new NotFoundException(MSG_FOLLOW_UP_NOT_FOUND);
    }
    return row;
  }

  /** Edit, finish, cancel, reopen and delete need the person in the reader's TASKS scope. */
  private assertAssigneeInScope(user: AuthUser, row: Row): void {
    if (!isInScope(user, TASKS, row.assigneeId)) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
  }

  /** `lockForFollowUp`, after this service's own checks; 409 when read-only. */
  private async lockRecord(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    record: RecordInfo,
  ): Promise<{ ownerId: string }> {
    const locked = await this.access(record.entity).lockForFollowUp(
      tx,
      user.companyId,
      record.id,
    );
    if (locked === null) throw new ConflictException(MSG_CHANGED);
    if (locked.readOnly) {
      // Nothing about a record the reader may not open, not even its state.
      throw new ConflictException(
        recordVisible(user, record.entity, locked.ownerId)
          ? MSG_RECORD_READ_ONLY
          : MSG_CHANGED,
      );
    }
    return { ownerId: locked.ownerId };
  }

  /**
   * `SELECT … FOR UPDATE` on the follow-up, then read it again: another
   * record, or a status that does not fit, is a 409 (the second of two
   * finishes lands here).
   */
  private async lockFollowUp(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    record: RecordInfo,
    expectedStatus: 'OPEN' | null = 'OPEN',
  ): Promise<Row> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"::text AS "id" FROM "FollowUp"
      WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
      FOR UPDATE`;
    if (locked.length === 0)
      throw new NotFoundException(MSG_FOLLOW_UP_NOT_FOUND);
    const row = await tx.followUp.findFirst({
      where: { id, companyId: user.companyId },
      select: ROW_SELECT,
    });
    if (row === null) throw new NotFoundException(MSG_FOLLOW_UP_NOT_FOUND);
    const now = recordOf(row);
    if (now.entity !== record.entity || now.id !== record.id) {
      throw new ConflictException(MSG_CHANGED);
    }
    if (expectedStatus !== null && row.status !== expectedStatus) {
      throw new ConflictException(MSG_CHANGED);
    }
    return row;
  }

  /**
   * The person a new follow-up made while finishing goes to: the same person,
   * or the caller when that person is inactive or no longer eligible. Locks
   * them before the record, as the lock order wants.
   */
  private async eligibleNext(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    row: Row,
  ): Promise<string> {
    if (row.assigneeId === user.id) return user.id;
    try {
      await this.users.lockAssignee(
        tx,
        user,
        row.assigneeId,
        [TASKS],
        'assigneeId',
      );
      return row.assigneeId;
    } catch (error) {
      if (error instanceof BadRequestException) return user.id;
      throw error;
    }
  }

  private async nextPerson(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    candidate: string,
    record: RecordInfo,
    recordOwnerId: string,
  ): Promise<string> {
    if (candidate === user.id) return user.id;
    try {
      await this.users.assertCanOpen(
        tx,
        user.companyId,
        candidate,
        moduleOf(record.entity),
        recordOwnerId,
        'assigneeId',
      );
      return candidate;
    } catch (error) {
      if (error instanceof BadRequestException) return user.id;
      throw error;
    }
  }

  /** The lead's `nextFollowUpAt` is worked out again after any write that touches its follow-ups. */
  private async syncLeadDate(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    entity: ReassignEntity,
    id: string,
  ): Promise<void> {
    if (entity !== 'LEADS') return;
    const next = await this.plan.nextDue(tx, user.companyId, id);
    await this.leads.setNextFollowUp(tx, user.companyId, id, next);
  }

  // --- the plan on a lead's card ---------------------------------------------------

  /**
   * The lead's newest plan. It is over when its last step is done and none is
   * missing, and the lead is not New (a lead sent back to New keeps only the
   * finished steps of the plan it lost).
   */
  private async newestPlan(
    db: ReadDb,
    user: AuthUser,
    leadId: string,
    lead: { status: string },
  ): Promise<NewestPlan> {
    const newest = await db.followUp.findFirst({
      where: {
        companyId: user.companyId,
        leadId,
        planId: { not: null },
      },
      orderBy: [{ createdAt: 'desc' }, { planStep: 'desc' }],
      select: { planId: true },
    });
    if (newest?.planId === null || newest === null) {
      return { rows: [], running: false, complete: false };
    }
    const rows = await db.followUp.findMany({
      where: { companyId: user.companyId, planId: newest.planId },
      orderBy: { planStep: 'asc' },
      select: ROW_SELECT,
    });
    const running = rows.some(
      (row) => row.status === 'OPEN' || row.status === 'WAITING',
    );
    const last = rows[rows.length - 1];
    const complete =
      !running &&
      last !== undefined &&
      lead.status !== 'NEW' &&
      last.planStep === rows.length &&
      last.status === 'DONE';
    return { rows, running, complete };
  }

  private async planBlock(
    user: AuthUser,
    leadId: string,
    view: { readOnly: boolean; status: string },
    newest: NewestPlan,
    shown: boolean,
  ): Promise<NonNullable<RecordFollowUps['plan']>> {
    const mayEditLead = hasPermission(user, 'LEADS', 'edit') && !view.readOnly;
    let startable = false;
    if (
      mayEditLead &&
      !newest.running &&
      hasPermission(user, TASKS, 'create') &&
      (view.status === 'NEW' ||
        view.status === 'ATC' ||
        view.status === 'CONTACTED') &&
      canStartOn(view.status)
    ) {
      try {
        startable = (await this.settings.followUpPlan(user.companyId)).enabled;
      } catch (error) {
        if (!(error instanceof InternalServerErrorException)) throw error;
        // A broken setting starts nothing; it is logged where it is read.
        startable = false;
      }
    }
    return {
      running: newest.running,
      steps: shown ? await this.toItems(this.prisma, user, newest.rows) : [],
      suggestUnreachable: await this.unreachableOf(user, leadId, view, newest),
      actions: {
        start: startable,
        stop:
          newest.running && mayEditLead && hasPermission(user, TASKS, 'edit'),
      },
    };
  }

  /** After the last step without an answer: offer "Mark as unqualified". */
  private async unreachableOf(
    user: AuthUser,
    leadId: string,
    view: { readOnly: boolean; status: string },
    newest: NewestPlan,
  ): Promise<boolean> {
    const last = newest.rows[newest.rows.length - 1];
    if (
      !newest.complete ||
      last?.outcome !== 'NO_ANSWER' ||
      view.status !== 'ATC' ||
      view.readOnly ||
      !hasPermission(user, 'LEADS', 'edit')
    ) {
      return false;
    }
    const open = await this.prisma.followUp.count({
      where: { companyId: user.companyId, leadId, status: 'OPEN' },
    });
    return open === 0;
  }

  private async suggestUnreachable(
    user: AuthUser,
    leadId: string,
  ): Promise<boolean> {
    if (!hasPermission(user, 'LEADS', 'view')) return false;
    try {
      const view = await this.leads.assertCanView(user, leadId);
      const newest = await this.newestPlan(this.prisma, user, leadId, view);
      return await this.unreachableOf(user, leadId, view, newest);
    } catch (error) {
      if (error instanceof HttpException) return false;
      throw error;
    }
  }

  // --- building items ------------------------------------------------------------

  private async itemById(user: AuthUser, id: string): Promise<FollowUpItem> {
    const [item] = await this.itemsByIds(user, [id]);
    if (item === undefined)
      throw new NotFoundException(MSG_FOLLOW_UP_NOT_FOUND);
    return item;
  }

  /** In the order asked; an id that is gone is skipped. */
  private async itemsByIds(
    user: AuthUser,
    ids: string[],
  ): Promise<FollowUpItem[]> {
    const rows = await this.prisma.followUp.findMany({
      where: { companyId: user.companyId, id: { in: ids } },
      select: ROW_SELECT,
    });
    const items = await this.toItems(this.prisma, user, rows);
    const byId = new Map(items.map((item) => [item.id, item]));
    return ids.flatMap((id) => {
      const item = byId.get(id);
      return item === undefined ? [] : [item];
    });
  }

  /**
   * Rows as the reader may see them. A record the reader may not open is not
   * named, typed or identified. Later steps of a plan show the date they would
   * really get if the current step were finished today (the one date rule).
   */
  private async toItems(
    db: ReadDb,
    user: AuthUser,
    rows: Row[],
  ): Promise<FollowUpItem[]> {
    if (rows.length === 0) return [];
    const timeZone = user.company.timezone;
    const today = companyDay(new Date(), timeZone);
    const planIds = [
      ...new Set(
        rows.flatMap((row) => (row.planId === null ? [] : [row.planId])),
      ),
    ];
    const totals = new Map<string, number>();
    const shown = new Map<string, Date>();
    const upNext = new Map<string, NonNullable<FollowUpItem['upNext']>>();
    if (planIds.length > 0) {
      const [counts, live] = await Promise.all([
        db.followUp.groupBy({
          by: ['planId'],
          where: { companyId: user.companyId, planId: { in: planIds } },
          _count: { _all: true },
        }),
        db.followUp.findMany({
          where: {
            companyId: user.companyId,
            planId: { in: planIds },
            status: { in: ['OPEN', 'WAITING'] },
          },
          orderBy: { planStep: 'asc' },
          select: {
            id: true,
            planId: true,
            planStep: true,
            status: true,
            type: true,
            title: true,
            dueAt: true,
            daysOff: true,
          },
        }),
      ]);
      for (const count of counts) {
        if (count.planId !== null) totals.set(count.planId, count._count._all);
      }
      const steps = live.flatMap((step): LiveStep[] =>
        step.status === 'OPEN' || step.status === 'WAITING'
          ? [{ ...step, status: step.status }]
          : [],
      );
      for (const planId of planIds) {
        const own = steps.filter((step) => step.planId === planId);
        const open = own.find((step) => step.status === 'OPEN');
        const waiting = own.filter((step) => step.status === 'WAITING');
        const first = waiting[0];
        if (first === undefined) continue;
        const days = shownDates(
          waiting.map((step) => dayOf(step.dueAt, timeZone)),
          open === undefined ? today : dayOf(open.dueAt, timeZone),
          today,
          first.daysOff,
        );
        waiting.forEach((step, index) => {
          const day = days[index];
          if (day !== undefined)
            shown.set(step.id, allDayInstant(day, timeZone));
        });
        upNext.set(planId, {
          type: first.type,
          title: first.title,
          dueAt: (shown.get(first.id) ?? first.dueAt).toISOString(),
        });
      }
    }

    return rows.map((row): FollowUpItem => {
      const record = recordOf(row);
      const visible = recordVisible(user, record.entity, record.ownerId);
      return {
        id: row.id,
        type: row.type,
        title: row.title,
        dueAt: (row.status === 'WAITING'
          ? (shown.get(row.id) ?? row.dueAt)
          : row.dueAt
        ).toISOString(),
        allDay: row.allDay,
        status: row.status,
        outcome: row.outcome,
        assignee: row.assignee,
        createdBy: row.createdBy,
        closedAt: row.closedAt?.toISOString() ?? null,
        closedBy: row.closedBy,
        record: visible
          ? { entity: record.entity, id: record.id, name: record.name }
          : null,
        recordHidden: !visible,
        plan:
          row.planId === null || row.planStep === null
            ? null
            : { step: row.planStep, total: totals.get(row.planId) ?? 0 },
        upNext:
          row.status === 'OPEN' && row.planId !== null
            ? (upNext.get(row.planId) ?? null)
            : null,
        actions: followUpActions(user, {
          status: row.status,
          type: row.type,
          assigneeId: row.assigneeId,
          automatic: row.planId !== null,
          record: {
            entity: record.entity,
            ownerId: record.ownerId,
            readOnly: record.readOnly,
            visible,
          },
        }),
      };
    });
  }

  /** One transaction; once more after a deadlock. */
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

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (
      hasCode(error, 'P2002') ||
      hasCode(error, 'P2003') ||
      isForeignKeyViolation(error) ||
      isDeadlock(error)
    ) {
      return new ConflictException(MSG_CHANGED);
    }
    this.logger.error(`[follow-ups:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
