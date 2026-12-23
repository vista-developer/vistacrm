import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import {
  REMINDER_ADMINS_MAX,
  REMINDER_LAST_DAY,
  SERVICE_REMINDER_WINDOW_DAYS,
} from '../common/constants';
import {
  addLocalDays,
  companyDay,
  zonedToInstant,
} from '../common/company-time';
import { describeSafeError } from '../common/errors/describe-error';
import { CatalogService } from '../catalog/catalog.service';
import {
  PermissionModule,
  type Prisma,
  type ReminderChannel,
  type ReminderSubject,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { fireTimes } from '../reminders/reminder-plan';
import { ReminderRegistry } from '../reminders/reminder.registry';
import type {
  ChangedSubject,
  CheckResult,
  CheckedItem,
  DayRange,
  EventRef,
  PlanFacts,
  Recipient,
  ReminderMessage,
  ReminderResolver,
  RoleKind,
} from '../reminders/reminder.types';
import { dateOnly, toDate } from '../sales-documents/dates';
import { DEFAULT_FOLLOW_UP_PLAN } from '../settings/follow-up-plan';
import { SettingsService } from '../settings/settings.service';
import { UsersService } from '../users/users.service';
import { OPEN_CYCLE_STATUSES, periodLabel } from './service-cycle-rules';
import {
  HIDDEN_CLIENT,
  daysBetween,
  phaseOf,
  renderStaffMessage,
  singleTitle,
  staffLine,
  workLink,
} from './service-reminder-text';

const SERVICES = PermissionModule.CLIENT_SERVICES;
const ACCOUNTS = PermissionModule.ACCOUNTS;
const MINUTE_MS = 60_000;
/** How long the days off of a company are remembered between checks. */
const DAYS_OFF_TTL_MS = MINUTE_MS;

export const MSG_SERVICE_DUE_DAYS =
  'Choose the due day or earlier. Use Service work overdue for later days';
export const MSG_SERVICE_OVERDUE_DAYS = `Choose 1 to ${REMINDER_LAST_DAY} days after the due day`;

/** Open work of live services and active clients (plan 25, 5.2). */
const OPEN_WHERE = {
  status: { in: [...OPEN_CYCLE_STATUSES] },
  clientService: { status: 'ACTIVE' },
  account: { status: 'ACTIVE', archivedAt: null },
} satisfies Prisma.ServiceCycleWhereInput;

const CHECK_SELECT = {
  id: true,
  companyId: true,
  assigneeId: true,
  serviceId: true,
  status: true,
  periodStart: true,
  periodEnd: true,
  dueDate: true,
  company: { select: { timezone: true } },
  service: { select: { name: true } },
  assignee: {
    select: { name: true, isActive: true, reportingManagerId: true },
  },
  clientService: { select: { status: true } },
  account: {
    select: { name: true, status: true, archivedAt: true, ownerId: true },
  },
} satisfies Prisma.ServiceCycleSelect;

type CheckRow = Prisma.ServiceCycleGetPayload<{ select: typeof CHECK_SELECT }>;

/**
 * The two service subjects (plan 25, 5.1): `SERVICE_DUE` and `SERVICE_OVERDUE`.
 * They read the same work; they differ only in which rules (days) they own.
 * The one reader of service work for reminders.
 */
export abstract class ServiceWorkReminderResolver implements ReminderResolver {
  abstract readonly subject: ReminderSubject;
  readonly recipientRoles = [
    'ASSIGNEE',
    'REPORTING_MANAGER',
    'ADMINS',
  ] as const;
  /** "Every day" is not offered to admins: volume (plan 25, Q7). */
  readonly dailyRoles = ['ASSIGNEE', 'REPORTING_MANAGER'] as const;
  readonly hasOwnTime = false;
  readonly timings = ['DAYS_AT_TIME', 'DAILY'] as const;
  readonly groupFamily = 'SERVICE';
  readonly serviceFilter = true;
  protected readonly logger = new Logger(ServiceWorkReminderResolver.name);

  private readonly daysOffCache = new Map<
    string,
    { daysOff: readonly number[]; at: number }
  >();

  constructor(
    protected readonly prisma: PrismaService,
    protected readonly settings: SettingsService,
    protected readonly users: UsersService,
    protected readonly catalog: CatalogService,
  ) {}

  /** The days a rule may use for one kind (plan 25, 5.5). */
  abstract dayRange(kind: RoleKind): DayRange | null;

  abstract dayMessage(kind: RoleKind): string;

  async knownServiceIds(
    companyId: string,
    ids: readonly string[],
  ): Promise<string[]> {
    if (ids.length === 0) return [];
    const refs = await this.catalog.refs(companyId, {
      serviceIds: ids,
      packageIds: [],
    });
    return [...refs.services.keys()];
  }

  // --- the change feed -----------------------------------------------------

  async changedSince(
    since: Date,
    after: string | null,
    limit: number,
  ): Promise<ChangedSubject[]> {
    const changed = { gte: since };
    const rows = await this.prisma.serviceCycle.findMany({
      where: {
        ...(after === null ? {} : { id: { gt: after } }),
        OR: [{ updatedAt: changed }, { clientService: { updatedAt: changed } }],
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: {
        id: true,
        updatedAt: true,
        clientService: { select: { updatedAt: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      changedAt:
        row.updatedAt.getTime() >= row.clientService.updatedAt.getTime()
          ? row.updatedAt
          : row.clientService.updatedAt,
    }));
  }

  async openIds(
    companyId: string,
    after: string | null,
    limit: number,
  ): Promise<string[]> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { timezone: true },
    });
    if (company === null) return [];
    const today = companyDay(new Date(), company.timezone);
    const rows = await this.prisma.serviceCycle.findMany({
      where: {
        companyId,
        ...OPEN_WHERE,
        dueDate: {
          gte: toDate(addLocalDays(today, -SERVICE_REMINDER_WINDOW_DAYS)),
          lte: toDate(addLocalDays(today, SERVICE_REMINDER_WINDOW_DAYS)),
        },
        ...(after === null ? {} : { id: { gt: after } }),
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async planFacts(id: string): Promise<PlanFacts | null> {
    const row = await this.prisma.serviceCycle.findFirst({
      where: { id, ...OPEN_WHERE },
      select: CHECK_SELECT,
    });
    if (row === null) return null;
    const timeZone = row.company.timezone;
    const dueAt = zonedToInstant(dateOnly(row.dueDate), '00:00', timeZone);
    if (dueAt === null) return null;
    const manager = row.assignee.reportingManagerId;
    const admins = await this.users.moduleAdminIds(
      row.companyId,
      SERVICES,
      REMINDER_ADMINS_MAX,
    );
    return {
      companyId: row.companyId,
      timeZone,
      dueAt,
      hasTime: false,
      serviceId: row.serviceId,
      recipients: {
        ASSIGNEE: [row.assigneeId],
        ...(manager === null ? {} : { REPORTING_MANAGER: [manager] }),
        ADMINS: admins,
      },
    };
  }

  // --- send-time checks ----------------------------------------------------

  /** Plan 25, 5.4, first "no" wins. */
  async check(
    event: EventRef,
    recipient: Recipient,
    now: Date,
  ): Promise<CheckResult> {
    const row: CheckRow | null = await this.prisma.serviceCycle.findFirst({
      where: { id: event.subjectId, companyId: event.companyId },
      select: CHECK_SELECT,
    });
    // 1. The work is gone or finished, the service is not running, the client is not active.
    if (
      row === null ||
      !(OPEN_CYCLE_STATUSES as readonly string[]).includes(row.status) ||
      row.clientService.status !== 'ACTIVE' ||
      row.account.status !== 'ACTIVE'
    ) {
      return { ok: false, reason: 'SUBJECT_CLOSED' };
    }
    // 2.
    if (row.account.archivedAt !== null) {
      return { ok: false, reason: 'RECORD_ARCHIVED' };
    }
    const rule = event.rule;
    const timeZone = row.company.timezone;
    // 3. The rule's services, and the plan the change feed made, must still hold.
    const only = rule.serviceIds ?? [];
    if (only.length > 0 && !only.includes(row.serviceId)) {
      return { ok: false, reason: 'STALE' };
    }
    const dueDay = dateOnly(row.dueDate);
    const dueAt = zonedToInstant(dueDay, '00:00', timeZone);
    if (dueAt === null) return { ok: false, reason: 'STALE' };
    const expected = fireTimes(
      rule,
      { dueAt, hasTime: false, timeZone },
      await this.daysOffOf(row.companyId, now),
      this.dayRange('STAFF'),
      'STAFF',
    );
    if (!expected.some((at) => at.getTime() === event.fireAt.getTime())) {
      return { ok: false, reason: 'STALE' };
    }
    // 4. The recipient is still the person, their manager, or an admin.
    const role =
      rule.recipientRoles.includes('ASSIGNEE') &&
      row.assigneeId === recipient.id
        ? 'ASSIGNEE'
        : rule.recipientRoles.includes('REPORTING_MANAGER') &&
            row.assignee.reportingManagerId === recipient.id
          ? 'REPORTING_MANAGER'
          : rule.recipientRoles.includes('ADMINS') &&
              (
                await this.users.moduleAdminIds(
                  row.companyId,
                  SERVICES,
                  REMINDER_ADMINS_MAX,
                )
              ).includes(recipient.id)
            ? 'ADMINS'
            : null;
    if (role === null) return { ok: false, reason: 'STALE' };
    // 5. Scope is checked again as the recipient.
    if (
      !hasPermission(recipient.access, SERVICES, 'view') ||
      !isInScope(recipient.access, SERVICES, row.assigneeId)
    ) {
      return { ok: false, reason: 'NO_ACCESS' };
    }
    // 6.
    const today = companyDay(now, timeZone);
    if (today !== companyDay(event.fireAt, timeZone)) {
      return { ok: false, reason: 'LATE' };
    }
    const phase = phaseOf(dueDay, today);
    const days =
      phase === 'BEFORE'
        ? daysBetween(today, dueDay)
        : phase === 'OVERDUE'
          ? daysBetween(dueDay, today)
          : 0;
    const seesClient =
      hasPermission(recipient.access, ACCOUNTS, 'view') &&
      isInScope(recipient.access, ACCOUNTS, row.account.ownerId);
    const client = seesClient ? row.account.name : HIDDEN_CLIENT;
    const item: CheckedItem = {
      eventId: event.id,
      role,
      timing: rule.timing,
      offsetDays: rule.offsetDays,
      grouped: rule.grouped,
      sortKey: dueAt.getTime(),
      label: 'Service work',
      time: null,
      line: staffLine({
        assigneeName: role === 'ASSIGNEE' ? null : row.assignee.name,
        assigneeInactive: !row.assignee.isActive,
        service: row.service.name,
        client,
        period: periodLabel(
          dateOnly(row.periodStart),
          row.periodEnd === null ? null : dateOnly(row.periodEnd),
        ),
        phase,
        days,
        waitingForDocuments: row.status === 'WAITING_DOCUMENTS',
      }),
      assignee: { id: row.assigneeId, name: row.assignee.name },
      link: workLink(row.id),
      phase,
      days,
      title: singleTitle({
        service: row.service.name,
        client,
        phase,
        days,
      }),
    };
    return { ok: true, item };
  }

  render(
    items: CheckedItem[],
    _recipient: Recipient,
    channel: ReminderChannel,
  ): ReminderMessage {
    return renderStaffMessage(items, channel);
  }

  /** Days off of the company, remembered for a minute. Falls back to the default. */
  private async daysOffOf(
    companyId: string,
    now: Date,
  ): Promise<readonly number[]> {
    const cached = this.daysOffCache.get(companyId);
    if (cached !== undefined && now.getTime() - cached.at < DAYS_OFF_TTL_MS) {
      return cached.daysOff;
    }
    let daysOff: readonly number[];
    try {
      daysOff = (await this.settings.followUpPlan(companyId)).daysOff;
    } catch (error) {
      this.logger.warn(
        `[client-services:serviceReminders] default days off company=${companyId}: ${describeSafeError(error)}`,
      );
      daysOff = DEFAULT_FOLLOW_UP_PLAN.daysOff;
    }
    this.daysOffCache.set(companyId, { daysOff, at: now.getTime() });
    return daysOff;
  }
}

/** `SERVICE_DUE`: days −30 to 0 (0 is the due day). No client schedule. */
@Injectable()
export class ServiceDueResolver
  extends ServiceWorkReminderResolver
  implements OnModuleInit
{
  readonly subject = 'SERVICE_DUE' as const;

  constructor(
    prisma: PrismaService,
    settings: SettingsService,
    users: UsersService,
    catalog: CatalogService,
    private readonly registry: ReminderRegistry,
  ) {
    super(prisma, settings, users, catalog);
  }

  onModuleInit(): void {
    this.registry.register(this);
  }

  dayRange(kind: RoleKind): DayRange | null {
    switch (kind) {
      case 'CLIENT':
        return null;
      case 'STAFF':
        return { min: -REMINDER_LAST_DAY, max: 0 };
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }

  dayMessage(): string {
    return MSG_SERVICE_DUE_DAYS;
  }
}

/** `SERVICE_OVERDUE`: days 1 to 30 after the due day. No client schedule. */
@Injectable()
export class ServiceOverdueResolver
  extends ServiceWorkReminderResolver
  implements OnModuleInit
{
  readonly subject = 'SERVICE_OVERDUE' as const;

  constructor(
    prisma: PrismaService,
    settings: SettingsService,
    users: UsersService,
    catalog: CatalogService,
    private readonly registry: ReminderRegistry,
  ) {
    super(prisma, settings, users, catalog);
  }

  onModuleInit(): void {
    this.registry.register(this);
  }

  dayRange(kind: RoleKind): DayRange | null {
    switch (kind) {
      case 'CLIENT':
        return null;
      case 'STAFF':
        return { min: 1, max: REMINDER_LAST_DAY };
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }

  dayMessage(): string {
    return MSG_SERVICE_OVERDUE_DAYS;
  }
}
