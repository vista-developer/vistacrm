import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { AuditService } from '../audit/audit.service';
import type { ClientServiceChangeValues } from '../audit/audit.types';
import { CatalogService } from '../catalog/catalog.service';
import { hasPermission } from '../common/authorization/has-permission';
import { ownerScope } from '../common/authorization/owner-scope';
import { companyDay, parseLocalDate } from '../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  SERVICE_END_MAX_DAYS_AHEAD,
  SERVICE_GAP_CYCLES_MAX,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import { fieldError } from '../common/errors/field-error';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { dateOnly, toDate } from '../sales-documents/dates';
import { sameVersion } from '../sales-documents/if-match';
import type { AssigneeOption } from '../users/users.types';
import { UsersService } from '../users/users.service';
import type { ClientServiceItem, Paginated } from './client-services.types';
import { ClientServicesService } from './client-services.service';
import {
  type AddClientServiceDto,
  type AssignClientServiceDto,
  type ClientServiceAssigneesDto,
  type EndClientServiceDto,
  type ListClientServicesDto,
  type ResumeClientServiceDto,
  type UpdateClientServiceDto,
  NOT_ASSIGNED,
} from './dto/client-service.dto';
import { EngagementLookupRegistry } from './engagement-lookup.registry';
import {
  dueDateOf,
  endDateProblem,
  OPEN_CYCLE_STATUSES,
  addMonthsClamped,
  latestStartedPeriod,
  periodsBefore,
  periodContaining,
  periodLabel,
  resumeAnchor,
} from './service-cycle-rules';
import {
  assigneeScopeSql,
  bump,
  MSG_ASSIGNEE,
  MSG_STALE,
  MSG_VERSION_REQUIRED,
  toHttpError,
} from './service-support';
import {
  CLIENT_SERVICE_SELECT,
  toClientServiceItem,
  type ClientServiceAbilities,
  type ClientServiceExtras,
  type ClientServiceRowFull,
} from './service-cycle-views';

const CS = PermissionModule.CLIENT_SERVICES;

const MSG_NOT_FOUND = 'Service not found';
const MSG_NO_ENGAGEMENT =
  'This client starts with its first payment. Add services from Change setup until then';
const MSG_HAS_SERVICE =
  'This client already has this service. Resume it instead';
const MSG_WAITING = 'Change this from the client setup until the first payment';
const MSG_ENDED = 'This service has ended. Resume it first';
const MSG_NOT_PAUSABLE = 'This service cannot be paused';
const MSG_NOT_RESUMABLE = 'This service is not paused or ended';
const MSG_ALREADY_ENDED = 'This service has already ended';
const MSG_HALF_RULE = 'Set both months and days, or neither';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_NEED_APPLY_FROM = 'Choose when the change starts';
const MSG_APPLY_WITHOUT_FREQUENCY = 'Only when changing how often';
const MSG_APPLY_TOO_FAR = 'Choose a date within the next 12 months';
const MSG_BAD_DATE = 'Enter a valid date';
const MSG_AFTER_PLANNED = 'Choose a date after the last planned work';
const MSG_LOAD_FAILED = 'Failed to load the services';
const MSG_SAVE_FAILED = 'Failed to save the service';

type DueRuleChange =
  | { kind: 'KEEP' }
  | { kind: 'CLEAR' }
  | { kind: 'SET'; months: number; days: number };

/** A due rule is both numbers, both null or both left out (4.4). */
function dueRuleChange(
  months: number | null | undefined,
  days: number | null | undefined,
): DueRuleChange {
  if (months === undefined && days === undefined) return { kind: 'KEEP' };
  if (months === null && days === null) return { kind: 'CLEAR' };
  if (typeof months === 'number' && typeof days === 'number') {
    return { kind: 'SET', months, days };
  }
  throw fieldError('dueDaysAfter', MSG_HALF_RULE);
}

type Db = Prisma.TransactionClient;

/**
 * Client services as the Services tab and the setup see them (plan 24, 4.1):
 * list, read, add, change, reassign, pause, resume and end. Every read applies
 * company and `CLIENT_SERVICES` assignee scope (a service with no assignee is
 * visible at Company scope only); every write locks the client service row
 * first, then its work rows by id, under `If-Match`. No file, mail or Chromium
 * call is made here.
 */
@Injectable()
export class ClientServiceManageService {
  private readonly logger = new Logger(ClientServiceManageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly catalog: CatalogService,
    private readonly accounts: AccountsService,
    private readonly lookup: EngagementLookupRegistry,
    private readonly clientServices: ClientServicesService,
  ) {}

  // --- reads -------------------------------------------------------------------

  async list(
    user: AuthUser,
    query: ListClientServicesDto,
  ): Promise<Paginated<ClientServiceItem>> {
    try {
      const and: Prisma.ClientServiceWhereInput[] = [this.scopeWhere(user)];
      if (query.accountIds !== undefined) {
        and.push({ accountId: { in: query.accountIds } });
      }
      if (query.statuses !== undefined) {
        and.push({ status: { in: query.statuses } });
      }
      if (query.serviceIds !== undefined) {
        and.push({ serviceId: { in: query.serviceIds } });
      }
      if (query.assigneeIds !== undefined) {
        const ids = query.assigneeIds.filter((id) => id !== NOT_ASSIGNED);
        and.push({
          OR: [
            ...(ids.length > 0 ? [{ assigneeId: { in: ids } }] : []),
            ...(query.assigneeIds.includes(NOT_ASSIGNED)
              ? [{ assigneeId: null }]
              : []),
          ],
        });
      }
      const where: Prisma.ClientServiceWhereInput = { AND: and };
      const order = query.order;
      const orderBy: Prisma.ClientServiceOrderByWithRelationInput[] =
        query.sort === 'createdAt'
          ? [{ createdAt: order }, { id: 'asc' }]
          : query.sort === 'nextDue'
            ? // The next period still to be planned stands in for the next due date.
              [
                { nextPeriodStart: { sort: order, nulls: 'last' } },
                { id: 'asc' },
              ]
            : [{ service: { name: order } }, { id: 'asc' }];
      const [total, rows] = await Promise.all([
        this.prisma.clientService.count({ where }),
        this.prisma.clientService.findMany({
          where,
          orderBy,
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: CLIENT_SERVICE_SELECT,
        }),
      ]);
      const items = await this.toItems(user, rows);
      return { items, total, page: query.page, limit: query.limit };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  async get(user: AuthUser, id: string): Promise<ClientServiceItem> {
    try {
      const row = await this.prisma.clientService.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: CLIENT_SERVICE_SELECT,
      });
      if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
      const [item] = await this.toItems(user, [row]);
      if (item === undefined) throw new NotFoundException(MSG_NOT_FOUND);
      return item;
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  /** Who can be given client service work: the existing picker, for this module. */
  async assigneeOptions(
    user: AuthUser,
    query: ClientServiceAssigneesDto,
  ): Promise<Paginated<AssigneeOption>> {
    try {
      return await this.users.assigneeOptions(user, {
        modules: ['CLIENT_SERVICES'],
        search: query.search,
        excludeId: query.excludeId,
        limit: query.limit,
      });
    } catch (error) {
      throw this.fail('assigneeOptions', error, MSG_LOAD_FAILED);
    }
  }

  // --- writes ------------------------------------------------------------------

  /** Adds a service to the client's active setup (Q11); work is made after the commit. */
  async add(
    user: AuthUser,
    dto: AddClientServiceDto,
  ): Promise<ClientServiceItem> {
    if (parseLocalDate(dto.startDate) === null) {
      throw fieldError('startDate', MSG_BAD_DATE);
    }
    const rule = dueRuleChange(
      dto.dueMonthsAfter ?? undefined,
      dto.dueDaysAfter ?? undefined,
    );
    if (rule.kind === 'CLEAR') throw fieldError('dueDaysAfter', MSG_HALF_RULE);
    try {
      // The company must be one the reader may see (404 otherwise).
      await this.accounts.assertCanView(user, dto.accountId);
      const id = await this.write((tx) => this.addWithin(tx, user, dto, rule));
      this.logger.log(
        `[client-services:add] actor=${user.id} service=${id} catalog=${dto.serviceId}`,
      );
      // Awaited (it never throws), so the response shows the work and its version.
      await this.clientServices.generateFor(id);
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('add', error, MSG_SAVE_FAILED, MSG_HAS_SERVICE);
    }
  }

  private async addWithin(
    tx: Db,
    user: AuthUser,
    dto: AddClientServiceDto,
    rule: DueRuleChange,
  ): Promise<string> {
    const companyId = user.companyId;
    if (!hasPermission(user, CS, 'assign')) {
      throw fieldError('assigneeId', MSG_ASSIGNEE);
    }
    const engagement = await this.lookup.activeForAccountWithin(
      tx,
      companyId,
      dto.accountId,
    );
    if (engagement === null) throw new ConflictException(MSG_NO_ENGAGEMENT);
    await this.catalog.lockServiceForAdd(tx, companyId, dto.serviceId);
    await this.users.lockAssignee(
      tx,
      user,
      dto.assigneeId,
      [CS],
      'assigneeId',
      MSG_ASSIGNEE,
    );
    const existing = await tx.clientService.findFirst({
      where: {
        companyId,
        engagementId: engagement.engagementId,
        serviceId: dto.serviceId,
      },
      select: { id: true },
    });
    if (existing !== null) throw new ConflictException(MSG_HAS_SERVICE);
    const created = await tx.clientService.create({
      data: {
        companyId,
        engagementId: engagement.engagementId,
        accountId: dto.accountId,
        serviceId: dto.serviceId,
        frequency: dto.frequency,
        startDate: toDate(dto.startDate),
        nextPeriodStart: toDate(dto.startDate),
        endDate:
          engagement.endDate === null ? null : toDate(engagement.endDate),
        assigneeId: dto.assigneeId,
        status: 'ACTIVE',
        ...(rule.kind === 'SET'
          ? { dueMonthsAfter: rule.months, dueDaysAfter: rule.days }
          : {}),
      },
      select: { id: true },
    });
    await this.audit.record(tx, user, [
      {
        action: 'clientservice.created',
        entityId: created.id,
        after: {
          accountId: dto.accountId,
          engagementId: engagement.engagementId,
          serviceId: dto.serviceId,
          frequency: dto.frequency,
          startDate: dto.startDate,
          assigneeId: dto.assigneeId,
          dueMonthsAfter: rule.kind === 'SET' ? rule.months : null,
          dueDaysAfter: rule.kind === 'SET' ? rule.days : null,
        },
      },
    ]);
    return created.id;
  }

  /** How often, first period and due rule (Q3, Q12). */
  async update(
    user: AuthUser,
    id: string,
    dto: UpdateClientServiceDto,
    ifMatch: string | undefined,
  ): Promise<ClientServiceItem> {
    const version = this.requireVersion(ifMatch);
    const rule = dueRuleChange(dto.dueMonthsAfter, dto.dueDaysAfter);
    if (
      dto.frequency === undefined &&
      dto.applyFrom === undefined &&
      rule.kind === 'KEEP'
    ) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    if (dto.applyFrom !== undefined) {
      if (parseLocalDate(dto.applyFrom) === null) {
        throw fieldError('applyFrom', MSG_BAD_DATE);
      }
      if (dto.frequency === undefined) {
        throw fieldError('applyFrom', MSG_APPLY_WITHOUT_FREQUENCY);
      }
      const today = companyDay(new Date(), user.company.timezone);
      if (dto.applyFrom > addMonthsClamped(today, 12)) {
        throw fieldError('applyFrom', MSG_APPLY_TOO_FAR);
      }
    }
    try {
      const regenerate = await this.write((tx) =>
        this.updateWithin(tx, user, id, dto, rule, version),
      );
      if (regenerate) await this.clientServices.generateFor(id);
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  private async updateWithin(
    tx: Db,
    user: AuthUser,
    id: string,
    dto: UpdateClientServiceDto,
    rule: DueRuleChange,
    version: string,
  ): Promise<boolean> {
    const companyId = user.companyId;
    const row = await this.lockService(tx, user, id, version);
    if (row.status === 'ENDED') throw new ConflictException(MSG_ENDED);
    const frequencyChange =
      dto.frequency !== undefined && dto.frequency !== row.frequency;
    if (frequencyChange && row.status === 'WAITING') {
      throw new ConflictException(MSG_WAITING);
    }
    const sameOverride =
      row.dueMonthsAfter !== null && row.dueDaysAfter !== null;
    const ruleChange =
      rule.kind === 'CLEAR'
        ? sameOverride
        : rule.kind === 'SET'
          ? !sameOverride ||
            row.dueMonthsAfter !== rule.months ||
            row.dueDaysAfter !== rule.days
          : false;
    if (!frequencyChange && !ruleChange) return false;

    // The rule work is made under once this change is saved.
    const catalogRule = {
      months: row.service.dueMonthsAfter,
      days: row.service.dueDaysAfter,
    };
    const effectiveRule =
      rule.kind === 'SET'
        ? { months: rule.months, days: rule.days }
        : rule.kind === 'CLEAR' || !sameOverride
          ? catalogRule
          : {
              months: row.dueMonthsAfter ?? catalogRule.months,
              days: row.dueDaysAfter ?? catalogRule.days,
            };
    const data: Prisma.ClientServiceUpdateManyMutationInput = {};
    const before: Partial<ClientServiceChangeValues> = {};
    const after: Partial<ClientServiceChangeValues> = {};
    await this.lockWorkRows(tx, companyId, id);

    if (frequencyChange && dto.frequency !== undefined) {
      if (dto.applyFrom === undefined) {
        throw fieldError('applyFrom', MSG_NEED_APPLY_FROM);
      }
      const touched = await tx.serviceCycle.findMany({
        where: {
          companyId,
          clientServiceId: id,
          OR: [
            { status: { not: 'NOT_STARTED' } },
            { note: { not: null } },
            { referenceNumber: { not: null } },
            { dueSetByHand: true },
            { attachments: { some: {} } },
            { documentRequests: { some: {} } },
          ],
        },
        select: { periodStart: true, periodEnd: true },
      });
      // The change starts after the whole period of the latest started work.
      const started = latestStartedPeriod(
        touched.map((work) => ({
          periodStart: dateOnly(work.periodStart),
          periodEnd: work.periodEnd === null ? null : dateOnly(work.periodEnd),
        })),
      );
      if (started !== null && dto.applyFrom <= started.until) {
        throw new ConflictException(
          `Work has started up to ${periodLabel(
            started.periodStart,
            started.periodEnd,
          )}. Choose a later date`,
        );
      }
      // A period cut by the new start is dropped (it would overlap the new first period).
      await this.clientServices.removeUntouchedWithin(tx, companyId, id, {
        reaching: dto.applyFrom,
      });
      // Old-frequency periods before the new start are still made, so there is no gap.
      const holder = row.assigneeId;
      if (
        row.status === 'ACTIVE' &&
        holder !== null &&
        row.nextPeriodStart !== null
      ) {
        const latest = await tx.serviceCycle.aggregate({
          where: { companyId, clientServiceId: id },
          _max: { sequence: true },
        });
        const owed = periodsBefore({
          frequency: row.frequency,
          nextPeriodStart: dateOnly(row.nextPeriodStart),
          latestSequence: latest._max.sequence ?? 0,
          applyFrom: dto.applyFrom,
          endDate: row.endDate === null ? null : dateOnly(row.endDate),
          dueMonthsAfter: effectiveRule.months,
          dueDaysAfter: effectiveRule.days,
          cap: SERVICE_GAP_CYCLES_MAX,
        });
        if (owed.length > 0) {
          await tx.serviceCycle.createMany({
            data: owed.map((work) => ({
              companyId,
              clientServiceId: id,
              accountId: row.accountId,
              serviceId: row.serviceId,
              assigneeId: holder,
              sequence: work.sequence,
              periodStart: toDate(work.periodStart),
              periodEnd:
                work.periodEnd === null ? null : toDate(work.periodEnd),
              dueDate: toDate(work.dueDate),
            })),
            skipDuplicates: true,
          });
        }
      }
      const left = await tx.serviceCycle.count({
        where: { companyId, clientServiceId: id },
      });
      data.frequency = dto.frequency;
      data.nextPeriodStart = toDate(dto.applyFrom);
      if (left === 0) data.startDate = toDate(dto.applyFrom);
      before.frequency = row.frequency;
      after.frequency = dto.frequency;
      after.applyFrom = dto.applyFrom;
    }

    if (ruleChange) {
      const months = rule.kind === 'SET' ? rule.months : null;
      const days = rule.kind === 'SET' ? rule.days : null;
      data.dueMonthsAfter = months;
      data.dueDaysAfter = days;
      before.dueMonthsAfter = row.dueMonthsAfter;
      before.dueDaysAfter = row.dueDaysAfter;
      after.dueMonthsAfter = months;
      after.dueDaysAfter = days;
      // Open work whose date nobody set by hand follows the rule (5.8).
      const open = await tx.serviceCycle.findMany({
        where: {
          companyId,
          clientServiceId: id,
          status: { in: [...OPEN_CYCLE_STATUSES] },
          dueSetByHand: false,
        },
        select: { id: true, periodStart: true, periodEnd: true, dueDate: true },
      });
      for (const work of open) {
        const start = dateOnly(work.periodStart);
        const due = dueDateOf(
          work.periodEnd === null ? start : dateOnly(work.periodEnd),
          effectiveRule.months,
          effectiveRule.days,
        );
        if (due !== dateOnly(work.dueDate)) {
          await tx.serviceCycle.updateMany({
            where: { id: work.id, companyId },
            data: { dueDate: toDate(due) },
          });
        }
      }
    }

    await tx.clientService.updateMany({
      where: { id, companyId },
      data: { ...data, updatedAt: bump(row.updatedAt) },
    });
    await this.audit.record(tx, user, [
      { action: 'clientservice.updated', entityId: id, before, after },
    ]);
    return frequencyChange;
  }

  /** Reassign a service, and with `moveOpenWork` its open work too (Q10). */
  async assign(
    user: AuthUser,
    id: string,
    dto: AssignClientServiceDto,
    ifMatch: string | undefined,
  ): Promise<ClientServiceItem> {
    const version = this.requireVersion(ifMatch);
    try {
      const wasUnassigned = await this.write((tx) =>
        this.assignWithin(tx, user, id, dto, version),
      );
      if (wasUnassigned) await this.clientServices.generateFor(id);
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('assign', error, MSG_SAVE_FAILED);
    }
  }

  private async assignWithin(
    tx: Db,
    user: AuthUser,
    id: string,
    dto: AssignClientServiceDto,
    version: string,
  ): Promise<boolean> {
    const companyId = user.companyId;
    const row = await this.lockService(tx, user, id, version);
    if (row.status === 'ENDED') throw new ConflictException(MSG_ENDED);
    await this.users.lockAssignee(
      tx,
      user,
      dto.assigneeId,
      [CS],
      'assigneeId',
      MSG_ASSIGNEE,
    );
    let moved = 0;
    if (dto.moveOpenWork) {
      await this.lockWorkRows(tx, companyId, id);
      const result = await tx.serviceCycle.updateMany({
        where: {
          companyId,
          clientServiceId: id,
          status: { in: [...OPEN_CYCLE_STATUSES] },
          assigneeId: { not: dto.assigneeId },
        },
        data: { assigneeId: dto.assigneeId },
      });
      moved = result.count;
    }
    const changed = row.assigneeId !== dto.assigneeId;
    if (!changed && moved === 0) return false;
    await tx.clientService.updateMany({
      where: { id, companyId },
      data: { assigneeId: dto.assigneeId, updatedAt: bump(row.updatedAt) },
    });
    await this.audit.record(tx, user, [
      {
        action: 'clientservice.assigned',
        entityId: id,
        before: { assigneeId: row.assigneeId },
        after: { assigneeId: dto.assigneeId, movedWork: moved },
      },
    ]);
    return row.assigneeId === null;
  }

  /** Stops new work; open work stays (5.8). */
  async pause(
    user: AuthUser,
    id: string,
    ifMatch: string | undefined,
  ): Promise<ClientServiceItem> {
    const version = this.requireVersion(ifMatch);
    try {
      await this.write(async (tx) => {
        const row = await this.lockService(tx, user, id, version);
        if (row.status !== 'ACTIVE' || row.frequency === 'ONE_TIME') {
          throw new ConflictException(MSG_NOT_PAUSABLE);
        }
        await tx.clientService.updateMany({
          where: { id, companyId: user.companyId },
          data: {
            status: 'PAUSED',
            pausedAt: new Date(),
            updatedAt: bump(row.updatedAt),
          },
        });
        await this.audit.record(tx, user, [
          { action: 'clientservice.paused', entityId: id },
        ]);
      });
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('pause', error, MSG_SAVE_FAILED);
    }
  }

  /** Continues from a date; the paused periods are never made (5.8). */
  async resume(
    user: AuthUser,
    id: string,
    dto: ResumeClientServiceDto,
    ifMatch: string | undefined,
  ): Promise<ClientServiceItem> {
    const version = this.requireVersion(ifMatch);
    if (parseLocalDate(dto.continueFrom) === null) {
      throw fieldError('continueFrom', MSG_BAD_DATE);
    }
    try {
      await this.write(async (tx) => {
        const companyId = user.companyId;
        const row = await this.lockService(tx, user, id, version);
        if (
          (row.status !== 'PAUSED' && row.status !== 'ENDED') ||
          row.frequency === 'ONE_TIME'
        ) {
          throw new ConflictException(MSG_NOT_RESUMABLE);
        }
        await this.lockWorkRows(tx, companyId, id);
        const latest = await tx.serviceCycle.findFirst({
          where: { companyId, clientServiceId: id },
          orderBy: { periodStart: 'desc' },
          select: { periodEnd: true },
        });
        const anchor = resumeAnchor({
          nextPeriodStart:
            row.nextPeriodStart === null ? null : dateOnly(row.nextPeriodStart),
          latestPeriodEnd:
            latest?.periodEnd == null ? null : dateOnly(latest.periodEnd),
          startDate: dateOnly(row.startDate),
        });
        if (dto.continueFrom < anchor) {
          throw fieldError('continueFrom', MSG_AFTER_PLANNED);
        }
        // A future end date stays; continuing past it would make a service that never runs.
        if (
          row.status === 'PAUSED' &&
          row.endDate !== null &&
          dto.continueFrom > dateOnly(row.endDate)
        ) {
          throw fieldError(
            'continueFrom',
            `This service ends on ${dateOnly(row.endDate)}. Choose an earlier date`,
          );
        }
        const next = periodContaining(anchor, row.frequency, dto.continueFrom);
        await tx.clientService.updateMany({
          where: { id, companyId },
          data: {
            status: 'ACTIVE',
            pausedAt: null,
            nextPeriodStart: toDate(next),
            ...(row.status === 'ENDED' ? { endDate: null, endedAt: null } : {}),
            updatedAt: bump(row.updatedAt),
          },
        });
        await this.audit.record(tx, user, [
          {
            action: 'clientservice.resumed',
            entityId: id,
            after: { continueFrom: dto.continueFrom },
          },
        ]);
      });
      await this.clientServices.generateFor(id);
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('resume', error, MSG_SAVE_FAILED);
    }
  }

  /** Ends on a date; planned work nobody started after it is removed (5.8). */
  async end(
    user: AuthUser,
    id: string,
    dto: EndClientServiceDto,
    ifMatch: string | undefined,
  ): Promise<ClientServiceItem> {
    const version = this.requireVersion(ifMatch);
    try {
      await this.write(async (tx) => {
        const companyId = user.companyId;
        const today = companyDay(new Date(), user.company.timezone);
        const row = await this.lockService(tx, user, id, version);
        if (row.status === 'WAITING') throw new ConflictException(MSG_WAITING);
        if (row.status === 'ENDED') {
          throw new ConflictException(MSG_ALREADY_ENDED);
        }
        const problem = endDateProblem(
          dto.endDate,
          dateOnly(row.startDate),
          today,
          SERVICE_END_MAX_DAYS_AHEAD,
        );
        if (problem !== null) throw fieldError('endDate', problem);
        await this.lockWorkRows(tx, companyId, id);
        const removed = await this.clientServices.removeUntouchedWithin(
          tx,
          companyId,
          id,
          row.frequency === 'ONE_TIME' ? 'ALL' : { after: dto.endDate },
        );
        const now = dto.endDate <= today;
        await tx.clientService.updateMany({
          where: { id, companyId },
          data: {
            endDate: toDate(dto.endDate),
            ...(now
              ? { status: 'ENDED', endedAt: new Date(), nextPeriodStart: null }
              : {}),
            updatedAt: bump(row.updatedAt),
          },
        });
        await this.audit.record(tx, user, [
          {
            action: 'clientservice.ended',
            entityId: id,
            after: { endDate: dto.endDate, removedWork: removed },
          },
        ]);
      });
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('end', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers -----------------------------------------------------------------

  private scopeWhere(user: AuthUser): Prisma.ClientServiceWhereInput {
    return {
      companyId: user.companyId,
      ...ownerScope(user, CS, 'assigneeId'),
    };
  }

  private requireVersion(ifMatch: string | undefined): string {
    if (ifMatch === undefined) {
      throw new HttpException(
        MSG_VERSION_REQUIRED,
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    return ifMatch;
  }

  /**
   * The client service, locked `FOR UPDATE`, read again in the reader's scope
   * (404 when out of scope), with the `If-Match` check (412).
   */
  private async lockService(
    tx: Db,
    user: AuthUser,
    id: string,
    version: string,
  ): Promise<ClientServiceRowFull> {
    const probe = await tx.clientService.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { id: true },
    });
    if (probe === null) throw new NotFoundException(MSG_NOT_FOUND);
    await tx.$queryRaw`
      SELECT "id" FROM "ClientService"
      WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
      FOR UPDATE`;
    const row = await tx.clientService.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: CLIENT_SERVICE_SELECT,
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    if (!sameVersion(version, row.updatedAt)) {
      throw new PreconditionFailedException(MSG_STALE);
    }
    return row;
  }

  /** Every work row of the service, locked in id order, after the service row. */
  private async lockWorkRows(
    tx: Db,
    companyId: string,
    clientServiceId: string,
  ): Promise<void> {
    await tx.$queryRaw`
      SELECT "id" FROM "ServiceCycle"
      WHERE "companyId" = ${companyId}::uuid
        AND "clientServiceId" = ${clientServiceId}::uuid
      ORDER BY "id" FOR UPDATE`;
  }

  /** Open counts, next due dates and started-work dates for a page, three reads. */
  private async toItems(
    user: AuthUser,
    rows: readonly ClientServiceRowFull[],
  ): Promise<ClientServiceItem[]> {
    if (rows.length === 0) return [];
    const companyId = user.companyId;
    const today = companyDay(new Date(), user.company.timezone);
    const ids = rows.map((row) => row.id);
    const scope = ownerScope(user, CS, 'assigneeId');
    const [openCounts, nextDues, started, names] = await Promise.all([
      this.prisma.serviceCycle.groupBy({
        by: ['clientServiceId'],
        where: {
          companyId,
          clientServiceId: { in: ids },
          status: { in: [...OPEN_CYCLE_STATUSES] },
          ...scope,
        },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<
        { clientServiceId: string; id: string; dueDate: Date; status: string }[]
      >`
        SELECT DISTINCT ON ("clientServiceId")
          "clientServiceId"::text AS "clientServiceId", "id"::text AS "id",
          "dueDate", "status"::text AS "status"
        FROM "ServiceCycle"
        WHERE "companyId" = ${companyId}::uuid
          AND "clientServiceId" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
          AND "status" IN ('NOT_STARTED', 'WAITING_DOCUMENTS', 'IN_PROGRESS', 'IN_REVIEW')
          ${assigneeScopeSql(user, CS, Prisma.sql`"assigneeId"`)}
        ORDER BY "clientServiceId", "dueDate", "id"`,
      this.prisma.serviceCycle.groupBy({
        by: ['clientServiceId'],
        where: {
          companyId,
          clientServiceId: { in: ids },
          OR: [
            { status: { not: 'NOT_STARTED' } },
            { note: { not: null } },
            { referenceNumber: { not: null } },
            { dueSetByHand: true },
            { attachments: { some: {} } },
            { documentRequests: { some: {} } },
          ],
          ...scope,
        },
        _max: { periodStart: true, periodEnd: true },
      }),
      this.accounts.resolveHistoryNames(user, [
        ...new Set(rows.map((row) => row.accountId)),
      ]),
    ]);
    const open = new Map(
      openCounts.map((row) => [
        row.clientServiceId,
        typeof row._count === 'object' ? (row._count._all ?? 0) : 0,
      ]),
    );
    const due = new Map(nextDues.map((row) => [row.clientServiceId, row]));
    const until = new Map(
      started.map((row) => {
        // The later of the last end and the last start (one-time work has no end).
        const days = [row._max.periodStart, row._max.periodEnd]
          .flatMap((day) =>
            day === null || day === undefined ? [] : [dateOnly(day)],
          )
          .sort();
        return [row.clientServiceId, days[days.length - 1] ?? null] as const;
      }),
    );
    const can: ClientServiceAbilities = {
      canCreate: hasPermission(user, CS, 'create'),
      canDelete: hasPermission(user, CS, 'delete'),
      canAssign: hasPermission(user, CS, 'assign'),
    };
    return rows.map((row) => {
      const next = due.get(row.id);
      const extras: ClientServiceExtras = {
        openWork: open.get(row.id) ?? 0,
        nextDue:
          next === undefined
            ? null
            : {
                id: next.id,
                dueDate: dateOnly(next.dueDate),
                status: next.status as ClientServiceExtrasStatus,
              },
        startedWorkUntil: until.get(row.id) ?? null,
      };
      return toClientServiceItem(row, extras, {
        today,
        clientNames: names,
        can,
      });
    });
  }

  /** One transaction; once more after a deadlock, then the caller maps it to 409. */
  private async write<T>(operation: (tx: Db) => Promise<T>): Promise<T> {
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
    duplicate = MSG_STALE,
  ): HttpException {
    return toHttpError(this.logger, method, error, fallback, duplicate);
  }
}

type ClientServiceExtrasStatus = NonNullable<
  ClientServiceExtras['nextDue']
>['status'];
