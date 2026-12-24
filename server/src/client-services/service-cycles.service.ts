import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  PreconditionFailedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import { ownerScope, scopeUserIds } from '../common/authorization/owner-scope';
import {
  narrowingClauses,
  type ReportNarrowing,
} from '../common/authorization/report-narrowing';
import { addLocalDays, companyDay } from '../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  REPORT_ROW_CAP,
  REPORT_STAFF_ROWS,
  SERVICE_BOARD_DONE_DAYS,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import { fieldError } from '../common/errors/field-error';
import { encodeCursor, parseCursor } from '../common/timeline-page';
import type { AuthUser } from '../common/types/auth-user';
import {
  PermissionModule,
  type Prisma,
  type ServiceCycleStatus,
} from '../generated/prisma/client';
import { CatalogService } from '../catalog/catalog.service';
import { sortInWords } from '../common/export/export-about';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import type { ExportServiceCyclesDto } from './dto/export-service-cycles.dto';
import {
  describeServiceCycleFilters,
  SERVICE_CYCLE_EXPORT_SPEC,
} from './service-cycle-export.columns';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentRequestDetailService } from './document-request-detail.service';
import { closeOpenRequest } from './document-request-close';
import { dateOnly, toDate } from '../sales-documents/dates';
import { sameVersion } from '../sales-documents/if-match';
import { UsersService } from '../users/users.service';
import type {
  ServiceBoard,
  ServiceWorkCard,
  ServiceWorkDetail,
  ServiceWorkHistory,
  ServiceWorkHistoryEntry,
  ServiceWorkSummary,
  ServiceWorkStates,
  ServiceOutcomeReport,
  Paginated,
  PersonRef,
} from './client-services.types';
import type {
  AssignServiceCycleDto,
  ChangeDueDateDto,
  ListServiceCyclesDto,
  MoveServiceCycleDto,
  ServiceBoardDto,
  ServiceWorkFiltersDto,
  ServiceWorkHistoryDto,
  UpdateServiceCycleDto,
} from './dto/service-cycle.dto';
import {
  BOARD_STATUSES,
  dueRange,
  isOpenStatus,
  moveProblem,
  movePatch,
  OPEN_CYCLE_STATUSES,
  outcomeCounts,
  outcomeWhere,
  ringStates,
  type OutcomeFacts,
  type ServiceOutcomeCounts,
  type StatusCounts,
} from './service-cycle-rules';
import {
  bump,
  MSG_ASSIGNEE,
  MSG_STALE,
  MSG_VERSION_REQUIRED,
  toHttpError,
} from './service-support';
import {
  toCard,
  toDetail,
  WORK_SELECT,
  type WorkRow,
  type WorkViewContext,
} from './service-cycle-views';

const CS = PermissionModule.CLIENT_SERVICES;

const MSG_NOT_FOUND = 'Work not found';
const MSG_BAD_CURSOR = 'Invalid cursor';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_DUE_ORDER = 'Choose a date on or after the first date';
const MSG_TOO_MUCH = 'There is too much to show. Choose a shorter period.';
const MSG_CLOSED_DUE = 'Finished work cannot change its due date';
const MSG_DUE_BEFORE_START =
  'The due date must be on or after the period starts';
const MSG_LOAD_FAILED = 'Failed to load the work';
const MSG_SAVE_FAILED = 'Failed to save the work';

type Db = Prisma.TransactionClient;

const ALL_STATUSES: readonly ServiceCycleStatus[] = [
  'NOT_STARTED',
  'WAITING_DOCUMENTS',
  'IN_PROGRESS',
  'IN_REVIEW',
  'DONE',
  'SKIPPED',
];

/** The filters a list, a board and a summary share. */
type WorkFilters = ServiceWorkFiltersDto & {
  statuses?: ListServiceCyclesDto['statuses'];
  clientServiceIds?: string[];
};

/**
 * Service work (plan 24): the board, the list, the summary, one piece with its
 * history, and the changes people make to it. Every query carries the company
 * and the `CLIENT_SERVICES` assignee scope; filters are ANDed with it. Work-only
 * writes lock only the work row, under `If-Match`.
 */
@Injectable()
export class ServiceCyclesService {
  private readonly logger = new Logger(ServiceCyclesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly accounts: AccountsService,
    private readonly requests: DocumentRequestDetailService,
    private readonly catalog: CatalogService,
  ) {}

  // --- reads -------------------------------------------------------------------

  /** The list's scope, filters, search and default statuses: one code path for the list and its export. */
  private listWhere(
    user: AuthUser,
    query: ListServiceCyclesDto,
  ): Prisma.ServiceCycleWhereInput {
    const today = companyDay(new Date(), user.company.timezone);
    // With an `outcomes` filter the outcome decides, so Skipped can be listed.
    const defaultStatuses: ServiceCycleStatus[] =
      query.outcomes !== undefined && query.outcomes.length > 0
        ? [...ALL_STATUSES]
        : [
            'NOT_STARTED',
            'WAITING_DOCUMENTS',
            'IN_PROGRESS',
            'IN_REVIEW',
            'DONE',
          ];
    return this.whereOf(user, query, today, {
      statuses: query.statuses ?? defaultStatuses,
    });
  }

  async list(
    user: AuthUser,
    query: ListServiceCyclesDto,
  ): Promise<Paginated<ServiceWorkCard>> {
    try {
      const today = companyDay(new Date(), user.company.timezone);
      const where = this.listWhere(user, query);
      const [total, rows] = await Promise.all([
        this.prisma.serviceCycle.count({ where }),
        this.prisma.serviceCycle.findMany({
          where,
          orderBy: this.orderOf(user, query),
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: WORK_SELECT,
        }),
      ]);
      const ctx = await this.contextOf(user, today, rows);
      return {
        items: rows.map((row) => toCard(row, ctx)),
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
    query: ExportServiceCyclesDto,
  ): Promise<ExportCount> {
    assertCanExport(user, CS);
    const where = this.listWhere(user, query);
    return countExport(
      { logger: this.logger },
      user,
      SERVICE_CYCLE_EXPORT_SPEC,
      () => this.prisma.serviceCycle.count({ where }),
    );
  }

  async exportFile(
    user: AuthUser,
    query: ExportServiceCyclesDto,
  ): Promise<ExportFile> {
    assertCanExport(user, CS);
    const where = this.listWhere(user, query);
    const today = companyDay(new Date(), user.company.timezone);
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: SERVICE_CYCLE_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.serviceCycle.count({ where }),
          page: async (db, skip, take) => {
            const rows = await db.serviceCycle.findMany({
              where,
              orderBy: this.orderOf(user, query),
              skip,
              take,
              select: WORK_SELECT,
            });
            const ctx = await this.contextOf(user, today, rows);
            return rows.map((row) => toCard(row, ctx));
          },
        },
        describeFilters: () =>
          describeServiceCycleFilters(query, {
            users: (ids) => this.users.namesByIds(user, CS, ids),
            accounts: (ids) => this.accounts.namesByIds(user, ids),
            services: (ids) =>
              this.catalog.serviceNames(this.prisma, user.companyId, ids),
          }),
        search: query.search ?? null,
        sortedBy: sortInWords(
          query.order === 'desc' ? `-${query.sort}` : query.sort,
        ),
        filterDefaults: { order: 'asc' },
      },
    );
  }

  /** One read per column; Done holds the last `SERVICE_BOARD_DONE_DAYS` days only. */
  async board(user: AuthUser, query: ServiceBoardDto): Promise<ServiceBoard> {
    try {
      const today = companyDay(new Date(), user.company.timezone);
      const since = addLocalDays(today, -SERVICE_BOARD_DONE_DAYS);
      const columns = await Promise.all(
        BOARD_STATUSES.map(async (status) => {
          const base = this.whereOf(user, query, today, {
            statuses: [status],
          });
          const where: Prisma.ServiceCycleWhereInput =
            status === 'DONE'
              ? { AND: [base, { completedOn: { gte: toDate(since) } }] }
              : base;
          const [total, rows] = await Promise.all([
            this.prisma.serviceCycle.count({ where }),
            this.prisma.serviceCycle.findMany({
              where,
              orderBy:
                status === 'DONE'
                  ? [{ completedOn: 'desc' }, { id: 'asc' }]
                  : [{ dueDate: 'asc' }, { id: 'asc' }],
              take: query.limit,
              select: WORK_SELECT,
            }),
          ]);
          return { status, total, rows };
        }),
      );
      const ctx = await this.contextOf(
        user,
        today,
        columns.flatMap((column) => column.rows),
      );
      return {
        columns: columns.map((column) => ({
          status: column.status,
          total: column.total,
          items: column.rows.map((row) => toCard(row, ctx)),
        })),
      };
    } catch (error) {
      throw this.fail('board', error, MSG_LOAD_FAILED);
    }
  }

  /** Counts for the line under the toolbar; the due and status filters do not apply to it. */
  async summary(
    user: AuthUser,
    query: ServiceWorkFiltersDto,
    options: { withUnassigned?: boolean } = {},
  ): Promise<ServiceWorkSummary> {
    try {
      const today = companyDay(new Date(), user.company.timezone);
      const open = this.whereOf(user, { ...query, due: undefined }, today, {
        statuses: [...OPEN_CYCLE_STATUSES],
      });
      const [overdue, dueNext7Days, openCount, unassigned] = await Promise.all([
        this.prisma.serviceCycle.count({
          where: {
            AND: [
              open,
              { dueDate: this.dateFilter(dueRange('OVERDUE', today)) },
            ],
          },
        }),
        this.prisma.serviceCycle.count({
          where: {
            AND: [
              open,
              { dueDate: this.dateFilter(dueRange('NEXT_7_DAYS', today)) },
            ],
          },
        }),
        this.prisma.serviceCycle.count({ where: open }),
        options.withUnassigned === false
          ? Promise.resolve(null)
          : this.countUnassigned(user),
      ]);
      return {
        overdue,
        dueNext7Days,
        open: openCount,
        servicesWithoutAssignee: unassigned,
      };
    } catch (error) {
      throw this.fail('summary', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Open work split for the dashboard's ring (plan 26 A2): two counts by
   * status over the summary's own where (company, scope, filters, open
   * statuses), one for work due before today and one for work due today or
   * later. `states.late` equals `summary().overdue` for the same filters.
   */
  async stateCounts(
    user: AuthUser,
    query: ServiceWorkFiltersDto,
  ): Promise<ServiceWorkStates> {
    try {
      const today = companyDay(new Date(), user.company.timezone);
      const open = this.whereOf(user, { ...query, due: undefined }, today, {
        statuses: [...OPEN_CYCLE_STATUSES],
      });
      const byStatus = async (
        dueDate: Prisma.DateTimeFilter,
      ): Promise<StatusCounts> => {
        const groups = await this.prisma.serviceCycle.groupBy({
          by: ['status'],
          where: { AND: [open, { dueDate }] },
          _count: { _all: true },
        });
        const counts: StatusCounts = {};
        for (const group of groups) counts[group.status] = group._count._all;
        return counts;
      };
      const [late, notLate] = await Promise.all([
        byStatus(this.dateFilter(dueRange('OVERDUE', today))),
        byStatus({ gte: toDate(today) }),
      ]);
      return ringStates(late, notLate);
    } catch (error) {
      throw this.fail('stateCounts', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Service work due in a period by outcome (plan 26 B.5.2): the lists' own
   * where (company, `CLIENT_SERVICES` scope, the staff and service filters)
   * over all six statuses and `dueDate` in `from..to`, plus the report scope on
   * the assignee. So each cell equals the Services list's total for
   * `due-between` (+ `outcome`, `service`, `who`). More than `REPORT_ROW_CAP`
   * pieces is a 422. Names only.
   */
  async outcomes(
    user: AuthUser,
    window: { from: string; to: string },
    input: ReportNarrowing & {
      assigneeIds?: string[] | undefined;
      serviceIds?: string[] | undefined;
    },
  ): Promise<ServiceOutcomeReport> {
    try {
      const today = companyDay(new Date(), user.company.timezone);
      const where: Prisma.ServiceCycleWhereInput = {
        AND: [
          this.whereOf(
            user,
            {
              dueFrom: window.from,
              dueTo: window.to,
              assigneeIds: input.assigneeIds,
              serviceIds: input.serviceIds,
            },
            today,
            { statuses: ALL_STATUSES },
          ),
          ...narrowingClauses(user, input, 'assigneeId'),
        ],
      };
      const total = await this.prisma.serviceCycle.count({ where });
      if (total > REPORT_ROW_CAP) {
        throw new UnprocessableEntityException(MSG_TOO_MUCH);
      }
      const rows = await this.prisma.serviceCycle.findMany({
        where,
        select: {
          dueDate: true,
          status: true,
          completedOn: true,
          serviceId: true,
          assigneeId: true,
        },
      });
      const facts = rows.map((row) => ({
        status: row.status,
        dueDate: dateOnly(row.dueDate),
        completedOn:
          row.completedOn === null ? null : dateOnly(row.completedOn),
        serviceId: row.serviceId,
        assigneeId: row.assigneeId,
      }));
      const serviceIds = [...new Set(facts.map((row) => row.serviceId))];
      const assigneeIds = [...new Set(facts.map((row) => row.assigneeId))];
      const [services, people] = await Promise.all([
        serviceIds.length === 0
          ? Promise.resolve([])
          : this.prisma.service.findMany({
              where: { companyId: user.companyId, id: { in: serviceIds } },
              select: { id: true, name: true },
            }),
        assigneeIds.length === 0
          ? Promise.resolve([])
          : this.prisma.user.findMany({
              where: { companyId: user.companyId, id: { in: assigneeIds } },
              select: { id: true, name: true, isActive: true },
            }),
      ]);
      const group = (key: (row: (typeof facts)[number]) => string) => {
        const map = new Map<string, OutcomeFacts[]>();
        for (const row of facts) {
          const list = map.get(key(row)) ?? [];
          list.push(row);
          map.set(key(row), list);
        }
        return map;
      };
      const serviceName = new Map(services.map((s) => [s.id, s.name]));
      const personRef = new Map(
        people.map((p) => [
          p.id,
          { id: p.id, name: p.name, active: p.isActive },
        ]),
      );
      const byService: ServiceOutcomeReport['byService'] = [];
      for (const [id, list] of group((row) => row.serviceId)) {
        const name = serviceName.get(id);
        if (name !== undefined) {
          byService.push({
            service: { id, name },
            ...outcomeCounts(list, today),
          });
        }
      }
      const byPerson: ServiceOutcomeReport['byPerson'] = [];
      for (const [id, list] of group((row) => row.assigneeId)) {
        const person = personRef.get(id);
        if (person !== undefined) {
          byPerson.push({ person, ...outcomeCounts(list, today) });
        }
      }
      const months = [...group((row) => row.dueDate.slice(0, 7))]
        .map(([month, list]) => ({ month, ...outcomeCounts(list, today) }))
        .sort((a, b) => a.month.localeCompare(b.month));
      const byDueThenName = <T extends ServiceOutcomeCounts>(
        a: T,
        b: T,
        nameA: string,
        nameB: string,
        idA: string,
        idB: string,
      ): number =>
        b.due - a.due || nameA.localeCompare(nameB) || idA.localeCompare(idB);
      byService.sort((a, b) =>
        byDueThenName(
          a,
          b,
          a.service.name,
          b.service.name,
          a.service.id,
          b.service.id,
        ),
      );
      byPerson.sort((a, b) =>
        byDueThenName(
          a,
          b,
          a.person.name,
          b.person.name,
          a.person.id,
          b.person.id,
        ),
      );
      return {
        today,
        totals: outcomeCounts(facts, today),
        months,
        byService,
        byPerson: byPerson.slice(0, REPORT_STAFF_ROWS),
      };
    } catch (error) {
      throw this.fail('outcomes', error, MSG_LOAD_FAILED);
    }
  }

  async get(user: AuthUser, id: string): Promise<ServiceWorkDetail> {
    try {
      const today = companyDay(new Date(), user.company.timezone);
      const row = await this.prisma.serviceCycle.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: WORK_SELECT,
      });
      if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
      const ctx = await this.contextOf(user, today, [row]);
      return toDetail(row, ctx, await this.requests.load(user, row, ctx));
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  async history(
    user: AuthUser,
    id: string,
    query: ServiceWorkHistoryDto,
  ): Promise<ServiceWorkHistory> {
    try {
      const cursor =
        query.cursor === undefined ? null : parseCursor(query.cursor);
      if (query.cursor !== undefined && cursor === null) {
        throw new BadRequestException(MSG_BAD_CURSOR);
      }
      const visible = await this.prisma.serviceCycle.count({
        where: { id, ...this.scopeWhere(user) },
      });
      if (visible === 0) throw new NotFoundException(MSG_NOT_FOUND);
      const { rows, users } = await this.audit.workHistory(
        user.companyId,
        id,
        cursor,
        query.limit + 1,
      );
      const page = rows.slice(0, query.limit);
      const last = page[page.length - 1];
      const nextCursor =
        rows.length > query.limit && last !== undefined
          ? encodeCursor({ at: last.at, source: 'H', id: last.id })
          : null;
      const person = (userId: string | null): PersonRef | null => {
        if (userId === null) return null;
        return users.get(userId) ?? null;
      };
      const items: ServiceWorkHistoryEntry[] = [];
      for (const row of page) {
        const entry = this.historyEntry(row, person);
        if (entry !== null) items.push(entry);
      }
      return { items, nextCursor };
    } catch (error) {
      throw this.fail('history', error, MSG_LOAD_FAILED);
    }
  }

  // --- writes ------------------------------------------------------------------

  /** Moves a piece of work to another status (5.6); Board drag and the card menu use this. */
  async move(
    user: AuthUser,
    id: string,
    dto: MoveServiceCycleDto,
    ifMatch: string | undefined,
  ): Promise<ServiceWorkDetail> {
    const version = this.requireVersion(ifMatch);
    try {
      const today = companyDay(new Date(), user.company.timezone);
      await this.write(async (tx) => {
        const row = await this.lockWork(tx, user, id, version);
        const current = {
          status: row.status,
          referenceNumber: row.referenceNumber,
        };
        const problem = moveProblem(current, dto, today);
        if (problem !== null) {
          if (problem.kind === 'CONFLICT') {
            throw new ConflictException(problem.message);
          }
          throw fieldError(problem.field, problem.message);
        }
        const patch = movePatch(current, dto, today);
        await tx.serviceCycle.updateMany({
          where: { id, companyId: user.companyId },
          data: {
            status: patch.status,
            statusChangedAt: new Date(),
            completedOn:
              patch.completedOn === null ? null : toDate(patch.completedOn),
            completedById: patch.completedByActor ? user.id : null,
            skipReason: patch.skipReason,
            referenceNumber: patch.referenceNumber,
            updatedAt: bump(row.updatedAt),
          },
        });
        // Leaving Waiting for documents ends the open request (plan 25, 5.8), same lock.
        const closedRequest =
          row.status === 'WAITING_DOCUMENTS' &&
          patch.status !== 'WAITING_DOCUMENTS'
            ? await closeOpenRequest(tx, {
                companyId: user.companyId,
                workId: id,
                userId: user.id,
                reason: 'WORK_MOVED',
              })
            : null;
        await this.audit.record(tx, user, [
          {
            action: 'servicecycle.status_changed',
            entityId: id,
            before: { status: row.status },
            after: {
              status: patch.status,
              ...(closedRequest === null
                ? {}
                : { documentsRequestClosed: true }),
              ...(patch.status === 'DONE'
                ? {
                    completedOn: patch.completedOn,
                    referenceNumber: patch.referenceNumber,
                  }
                : {}),
              ...(patch.status === 'SKIPPED'
                ? { skipReason: patch.skipReason }
                : {}),
            },
          },
        ]);
      });
      this.logger.log(
        `[client-services:move] actor=${user.id} work=${id} to=${dto.status}`,
      );
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('move', error, MSG_SAVE_FAILED);
    }
  }

  /** The note and the reference number; the note's text is never audited. */
  async update(
    user: AuthUser,
    id: string,
    dto: UpdateServiceCycleDto,
    ifMatch: string | undefined,
  ): Promise<ServiceWorkDetail> {
    const version = this.requireVersion(ifMatch);
    if (dto.note === undefined && dto.referenceNumber === undefined) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    try {
      await this.write(async (tx) => {
        const row = await this.lockWork(tx, user, id, version);
        const noteChanged =
          dto.note !== undefined && (dto.note ?? null) !== row.note;
        const referenceChanged =
          dto.referenceNumber !== undefined &&
          (dto.referenceNumber ?? null) !== row.referenceNumber;
        if (!noteChanged && !referenceChanged) return;
        await tx.serviceCycle.updateMany({
          where: { id, companyId: user.companyId },
          data: {
            ...(noteChanged ? { note: dto.note ?? null } : {}),
            ...(referenceChanged
              ? { referenceNumber: dto.referenceNumber ?? null }
              : {}),
            updatedAt: bump(row.updatedAt),
          },
        });
        await this.audit.record(tx, user, [
          {
            action: 'servicecycle.updated',
            entityId: id,
            before: referenceChanged
              ? { referenceNumber: row.referenceNumber }
              : {},
            after: {
              ...(referenceChanged
                ? { referenceNumber: dto.referenceNumber ?? null }
                : {}),
              ...(noteChanged ? { noteChanged: true } : {}),
            },
          },
        ]);
      });
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  /** Gives one piece of work to someone else; the service keeps its assignee (Q10). */
  async assign(
    user: AuthUser,
    id: string,
    dto: AssignServiceCycleDto,
    ifMatch: string | undefined,
  ): Promise<ServiceWorkDetail> {
    const version = this.requireVersion(ifMatch);
    try {
      await this.write(async (tx) => {
        const row = await this.lockWork(tx, user, id, version);
        await this.users.lockAssignee(
          tx,
          user,
          dto.assigneeId,
          [CS],
          'assigneeId',
          MSG_ASSIGNEE,
        );
        if (row.assignee.id === dto.assigneeId) return;
        await tx.serviceCycle.updateMany({
          where: { id, companyId: user.companyId },
          data: { assigneeId: dto.assigneeId, updatedAt: bump(row.updatedAt) },
        });
        await this.audit.record(tx, user, [
          {
            action: 'servicecycle.assigned',
            entityId: id,
            before: { assigneeId: row.assignee.id },
            after: { assigneeId: dto.assigneeId },
          },
        ]);
      });
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('assign', error, MSG_SAVE_FAILED);
    }
  }

  /** One due date, by hand (an extension); the reason is kept in the audit row only (5.9). */
  async changeDueDate(
    user: AuthUser,
    id: string,
    dto: ChangeDueDateDto,
    ifMatch: string | undefined,
  ): Promise<ServiceWorkDetail> {
    const version = this.requireVersion(ifMatch);
    try {
      await this.write(async (tx) => {
        const row = await this.lockWork(tx, user, id, version);
        if (!isOpenStatus(row.status)) {
          throw new ConflictException(MSG_CLOSED_DUE);
        }
        if (dto.dueDate < dateOnly(row.periodStart)) {
          throw fieldError('dueDate', MSG_DUE_BEFORE_START);
        }
        const before = dateOnly(row.dueDate);
        if (dto.dueDate === before) return;
        await tx.serviceCycle.updateMany({
          where: { id, companyId: user.companyId },
          data: {
            dueDate: toDate(dto.dueDate),
            dueSetByHand: true,
            updatedAt: bump(row.updatedAt),
          },
        });
        await this.audit.record(tx, user, [
          {
            action: 'servicecycle.due_changed',
            entityId: id,
            before: { dueDate: before },
            after: { dueDate: dto.dueDate, reason: dto.reason },
          },
        ]);
      });
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('changeDueDate', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers -----------------------------------------------------------------

  private scopeWhere(user: AuthUser): Prisma.ServiceCycleWhereInput {
    return {
      companyId: user.companyId,
      ...ownerScope(user, CS, 'assigneeId'),
    };
  }

  private dateFilter(
    range: ReturnType<typeof dueRange>,
  ): Prisma.DateTimeFilter {
    return {
      ...(range.gte === undefined ? {} : { gte: toDate(range.gte) }),
      ...(range.gt === undefined ? {} : { gt: toDate(range.gt) }),
      ...(range.lte === undefined ? {} : { lte: toDate(range.lte) }),
      ...(range.lt === undefined ? {} : { lt: toDate(range.lt) }),
    };
  }

  /** Company, scope, then every filter ANDed on top. */
  private whereOf(
    user: AuthUser,
    filters: WorkFilters,
    today: string,
    fixed: { statuses: readonly ServiceCycleStatus[] },
  ): Prisma.ServiceCycleWhereInput {
    const and: Prisma.ServiceCycleWhereInput[] = [this.scopeWhere(user)];
    and.push({ status: { in: [...fixed.statuses] } });
    if (filters.due !== undefined && filters.due.length > 0) {
      and.push({
        status: { in: [...OPEN_CYCLE_STATUSES] },
        OR: filters.due.map((bucket): Prisma.ServiceCycleWhereInput => ({
          dueDate: this.dateFilter(dueRange(bucket, today)),
        })),
      });
    }
    if (filters.dueFrom !== undefined || filters.dueTo !== undefined) {
      if (
        filters.dueFrom !== undefined &&
        filters.dueTo !== undefined &&
        filters.dueTo < filters.dueFrom
      ) {
        throw fieldError('dueTo', MSG_DUE_ORDER);
      }
      and.push({
        dueDate: {
          ...(filters.dueFrom === undefined
            ? {}
            : { gte: toDate(filters.dueFrom) }),
          ...(filters.dueTo === undefined
            ? {}
            : { lte: toDate(filters.dueTo) }),
        },
      });
    }
    if (filters.outcomes !== undefined && filters.outcomes.length > 0) {
      and.push({
        OR: filters.outcomes.map((outcome): Prisma.ServiceCycleWhereInput =>
          outcomeWhere(outcome, today, this.prisma.serviceCycle.fields),
        ),
      });
    }
    if (filters.assigneeIds !== undefined) {
      and.push({ assigneeId: { in: filters.assigneeIds } });
    }
    if (filters.serviceIds !== undefined) {
      and.push({ serviceId: { in: filters.serviceIds } });
    }
    if (filters.accountIds !== undefined) {
      and.push({ accountId: { in: filters.accountIds } });
    }
    if (filters.clientServiceIds !== undefined) {
      and.push({ clientServiceId: { in: filters.clientServiceIds } });
    }
    const search = filters.search?.trim();
    if (search !== undefined && search !== '') {
      const visible = this.accounts.viewWhere(user);
      and.push({
        OR: [
          { service: { name: { contains: search, mode: 'insensitive' } } },
          { referenceNumber: { contains: search, mode: 'insensitive' } },
          // Client names are searched only among companies the reader may see.
          ...(visible === null
            ? []
            : [
                {
                  account: {
                    is: {
                      AND: [
                        visible,
                        { name: { contains: search, mode: 'insensitive' } },
                      ],
                    },
                  },
                } satisfies Prisma.ServiceCycleWhereInput,
              ]),
        ],
      });
    }
    return { AND: and };
  }

  private orderOf(
    user: AuthUser,
    query: ListServiceCyclesDto,
  ): Prisma.ServiceCycleOrderByWithRelationInput[] {
    const order = query.order;
    switch (query.sort) {
      case 'periodStart':
        return [{ periodStart: order }, { id: 'asc' }];
      case 'service':
        return [{ service: { name: order } }, { id: 'asc' }];
      case 'client':
        // Only a reader who sees every company may order by name; otherwise
        // hidden names would shape the order. Fall back to the due date.
        return this.accounts.viewWhere(user) === null ||
          scopeUserIds(user, PermissionModule.ACCOUNTS) !== null
          ? [{ dueDate: order }, { id: 'asc' }]
          : [{ account: { name: order } }, { id: 'asc' }];
      case 'updatedAt':
        return [{ updatedAt: order }, { id: 'asc' }];
      case 'dueDate':
        return [{ dueDate: order }, { id: 'asc' }];
      default: {
        const unreachable: never = query.sort;
        return unreachable;
      }
    }
  }

  /** Services with no one assigned, for readers who may assign at Company scope only. */
  private async countUnassigned(user: AuthUser): Promise<number | null> {
    if (!hasPermission(user, CS, 'assign') || scopeUserIds(user, CS) !== null) {
      return null;
    }
    return this.prisma.clientService.count({
      where: {
        companyId: user.companyId,
        assigneeId: null,
        status: { in: ['WAITING', 'ACTIVE'] },
      },
    });
  }

  /** Capabilities and the names of the companies the reader may see. */
  private async contextOf(
    user: AuthUser,
    today: string,
    rows: readonly WorkRow[],
  ): Promise<WorkViewContext> {
    const names = await this.accounts.resolveHistoryNames(user, [
      ...new Set(rows.map((row) => row.accountId)),
    ]);
    return {
      today,
      clientNames: names,
      canMove: hasPermission(user, CS, 'edit'),
      canAssign: hasPermission(user, CS, 'assign'),
      canSend: hasPermission(user, CS, 'send'),
      timeZone: user.company.timezone,
    };
  }

  private historyEntry(
    row: {
      id: string;
      at: Date;
      action: string;
      actorId: string | null;
      before: unknown;
      after: unknown;
    },
    person: (id: string | null) => PersonRef | null,
  ): ServiceWorkHistoryEntry | null {
    const before = asObject(row.before);
    const after = asObject(row.after);
    const base: ServiceWorkHistoryEntry = {
      id: row.id,
      action: 'UPDATED',
      at: row.at.toISOString(),
      actor: person(row.actorId),
      fromStatus: null,
      toStatus: null,
      completedOn: null,
      referenceNumber: null,
      skipReason: null,
      noteChanged: false,
      fromAssignee: null,
      toAssignee: null,
      fromDue: null,
      toDue: null,
      reason: null,
    };
    switch (row.action) {
      case 'servicecycle.status_changed':
        return {
          ...base,
          action: 'STATUS_CHANGED',
          fromStatus: statusOf(before.status),
          toStatus: statusOf(after.status),
          completedOn: str(after.completedOn),
          referenceNumber: str(after.referenceNumber),
          skipReason: str(after.skipReason),
        };
      case 'servicecycle.updated':
        return {
          ...base,
          action: 'UPDATED',
          referenceNumber: str(after.referenceNumber),
          noteChanged: after.noteChanged === true,
        };
      case 'servicecycle.assigned':
        return {
          ...base,
          action: 'ASSIGNED',
          fromAssignee: person(str(before.assigneeId)),
          toAssignee: person(str(after.assigneeId)),
        };
      case 'servicecycle.due_changed':
        return {
          ...base,
          action: 'DUE_CHANGED',
          fromDue: str(before.dueDate),
          toDue: str(after.dueDate),
          reason: str(after.reason),
        };
      case 'servicecycle.documents_requested':
        return { ...base, action: 'DOCUMENTS_REQUESTED' };
      case 'servicecycle.documents_stopped':
        return { ...base, action: 'DOCUMENTS_STOPPED' };
      default:
        return null;
    }
  }

  requireVersion(ifMatch: string | undefined): string {
    if (ifMatch === undefined) {
      throw new HttpException(
        MSG_VERSION_REQUIRED,
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    return ifMatch;
  }

  /**
   * The work row locked `FOR UPDATE`, read again in the reader's scope (404
   * when out of scope), with the `If-Match` check (412). Only this row is locked.
   */
  async lockWork(
    tx: Db,
    user: AuthUser,
    id: string,
    version: string,
  ): Promise<WorkRow> {
    const probe = await tx.serviceCycle.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { id: true },
    });
    if (probe === null) throw new NotFoundException(MSG_NOT_FOUND);
    await tx.$queryRaw`
      SELECT "id" FROM "ServiceCycle"
      WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
      FOR UPDATE`;
    const row = await tx.serviceCycle.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: WORK_SELECT,
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    if (!sameVersion(version, row.updatedAt)) {
      throw new PreconditionFailedException(MSG_STALE);
    }
    return row;
  }

  async write<T>(operation: (tx: Db) => Promise<T>): Promise<T> {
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
    fallback: string,
  ): HttpException {
    return toHttpError(this.logger, method, error, fallback, MSG_STALE);
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

const STATUS_VALUES = [
  'NOT_STARTED',
  'WAITING_DOCUMENTS',
  'IN_PROGRESS',
  'IN_REVIEW',
  'DONE',
  'SKIPPED',
] as const;

function statusOf(value: unknown): (typeof STATUS_VALUES)[number] | null {
  return STATUS_VALUES.find((status) => status === value) ?? null;
}
