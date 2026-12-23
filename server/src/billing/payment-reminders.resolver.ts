import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import {
  PAYMENT_REMINDER_LAST_DAY,
  REMINDER_ADMINS_MAX,
  REMINDER_CLIENT_CONTACTS_MAX,
} from '../common/constants';
import { companyDay, zonedToInstant } from '../common/company-time';
import { describeSafeError } from '../common/errors/describe-error';
import { ContactsService } from '../contacts/contacts.service';
import {
  PermissionModule,
  type BillingCycleStatus,
  type EngagementStatus,
  type Prisma,
  type ReminderChannel,
  type ReminderSubject,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { fireTimes, roleKindOf } from '../reminders/reminder-plan';
import { ReminderRegistry } from '../reminders/reminder.registry';
import type {
  ChangedSubject,
  CheckResult,
  CheckedItem,
  ClientCheckResult,
  ClientCheckedItem,
  ClientReminderMessage,
  ContactRecipient,
  DayRange,
  EventRef,
  PlanFacts,
  Recipient,
  ReminderMessage,
  ReminderResolver,
  RoleKind,
} from '../reminders/reminder.types';
import {
  PeriodDocumentRegistry,
  type PeriodDocument,
} from '../sales-documents/period-document.registry';
import { dateOnly } from '../sales-documents/dates';
import { DEFAULT_FOLLOW_UP_PLAN } from '../settings/follow-up-plan';
import { SettingsService } from '../settings/settings.service';
import { UsersService } from '../users/users.service';
import { outstandingOf } from './cycle-rules';
import {
  clientBlock,
  clientPeriodText,
  cycleLink,
  daysBetween,
  laterDay,
  periodText,
  phaseOf,
  renderClientMessage,
  renderStaffMessage,
  staffLine,
} from './payment-reminder-text';

const BILLING = PermissionModule.BILLING;
const MINUTE_MS = 60_000;
/** How long the days off of a company are remembered between checks. */
const DAYS_OFF_TTL_MS = MINUTE_MS;

const OPEN_STATUSES: BillingCycleStatus[] = ['UNPAID', 'PARTIAL'];
const REMINDED_ENGAGEMENTS: EngagementStatus[] = ['PENDING', 'ACTIVE'];

/** Open periods of live setups on open deals (plan 23, 5.2). */
const OPEN_WHERE = {
  status: { in: OPEN_STATUSES },
  engagement: {
    status: { in: REMINDED_ENGAGEMENTS },
    deal: { archivedAt: null },
  },
} satisfies Prisma.BillingCycleWhereInput;

const CHECK_SELECT = {
  id: true,
  companyId: true,
  sequence: true,
  periodStart: true,
  periodEnd: true,
  dueDate: true,
  currency: true,
  amount: true,
  paidAmount: true,
  status: true,
  company: { select: { timezone: true } },
  engagement: {
    select: {
      status: true,
      accountId: true,
      billingInterval: true,
      deal: {
        select: {
          ownerId: true,
          archivedAt: true,
          account: { select: { name: true } },
          owner: {
            select: {
              name: true,
              email: true,
              isActive: true,
              reportingManagerId: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.BillingCycleSelect;

type CheckRow = Prisma.BillingCycleGetPayload<{ select: typeof CHECK_SELECT }>;

/** What both subjects need to know once the period passed the shared checks. */
type OpenPeriod = {
  row: CheckRow;
  timeZone: string;
  /** The date reminders count from (plan 23, 5.2). */
  dueDay: string;
  dueAt: Date;
  outstanding: Prisma.Decimal;
  document: PeriodDocument | null;
};

/**
 * The two payment subjects (plan 23, 5.1): `PAYMENT_DUE` and
 * `PAYMENT_OVERDUE`. They read the same periods; they differ only in which
 * rules (days) they own. The one reader of billing periods for reminders.
 */
export abstract class PaymentReminderResolver implements ReminderResolver {
  abstract readonly subject: ReminderSubject;
  readonly recipientRoles = ['OWNER', 'REPORTING_MANAGER', 'ADMINS'] as const;
  readonly hasOwnTime = false;
  readonly timings = ['DAYS_AT_TIME', 'DAILY'] as const;
  readonly groupFamily = 'PAYMENT';
  protected readonly logger = new Logger(PaymentReminderResolver.name);

  private readonly daysOffCache = new Map<
    string,
    { daysOff: readonly number[]; at: number }
  >();

  constructor(
    protected readonly prisma: PrismaService,
    protected readonly settings: SettingsService,
    protected readonly users: UsersService,
    protected readonly contacts: ContactsService,
    protected readonly documents: PeriodDocumentRegistry,
  ) {}

  /** The days a rule may use for one kind (plan 23, 5.5). */
  abstract dayRange(kind: RoleKind): DayRange | null;

  // --- the change feed -----------------------------------------------------

  async changedSince(
    since: Date,
    after: string | null,
    limit: number,
  ): Promise<ChangedSubject[]> {
    const changed = { gte: since };
    const rows = await this.prisma.billingCycle.findMany({
      where: {
        ...(after === null ? {} : { id: { gt: after } }),
        OR: [
          { updatedAt: changed },
          { engagement: { updatedAt: changed } },
          { engagement: { deal: { updatedAt: changed } } },
          { proformas: { some: { updatedAt: changed } } },
          {
            engagement: {
              account: { contacts: { some: { updatedAt: changed } } },
            },
          },
        ],
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: {
        id: true,
        updatedAt: true,
        engagement: {
          select: {
            updatedAt: true,
            deal: { select: { updatedAt: true } },
            account: {
              select: {
                contacts: {
                  where: { updatedAt: changed },
                  orderBy: { updatedAt: 'desc' },
                  take: 1,
                  select: { updatedAt: true },
                },
              },
            },
          },
        },
        proformas: {
          where: { updatedAt: changed },
          orderBy: { updatedAt: 'desc' },
          take: 1,
          select: { updatedAt: true },
        },
      },
    });
    // The newest of the moments that made the period worth planning again.
    return rows.map((row) => {
      const moments = [
        row.updatedAt,
        row.engagement.updatedAt,
        row.engagement.deal.updatedAt,
        ...row.proformas.map((proforma) => proforma.updatedAt),
        ...row.engagement.account.contacts.map((contact) => contact.updatedAt),
      ];
      return {
        id: row.id,
        changedAt: moments.reduce((a, b) =>
          a.getTime() >= b.getTime() ? a : b,
        ),
      };
    });
  }

  async openIds(
    companyId: string,
    after: string | null,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.billingCycle.findMany({
      where: {
        companyId,
        ...OPEN_WHERE,
        ...(after === null ? {} : { id: { gt: after } }),
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async planFacts(id: string): Promise<PlanFacts | null> {
    const row = await this.prisma.billingCycle.findFirst({
      where: { id, ...OPEN_WHERE },
      select: CHECK_SELECT,
    });
    if (row === null) return null;
    if (outstandingOf(row.amount, row.paidAmount).lte(0)) return null;
    const companyId = row.companyId;
    const timeZone = row.company.timezone;
    const documents = await this.documents.forPeriods(companyId, [id]);
    const dueDay = laterDay(
      dateOnly(row.dueDate),
      documents.get(id)?.dueOn ?? null,
    );
    const dueAt = zonedToInstant(dueDay, '00:00', timeZone);
    if (dueAt === null) return null;
    const deal = row.engagement.deal;
    const manager = deal.owner.reportingManagerId;
    const [admins, contactIds] = await Promise.all([
      this.users.billingAdminIds(companyId, REMINDER_ADMINS_MAX),
      this.contacts.reminderContactIds(
        companyId,
        row.engagement.accountId,
        REMINDER_CLIENT_CONTACTS_MAX,
      ),
    ]);
    return {
      companyId,
      timeZone,
      dueAt,
      hasTime: false,
      recipients: {
        OWNER: [deal.ownerId],
        ...(manager === null ? {} : { REPORTING_MANAGER: [manager] }),
        ADMINS: admins,
        CLIENT_BILLING_CONTACTS: contactIds,
      },
    };
  }

  // --- send-time checks ----------------------------------------------------

  /** Steps 1 to 4 of plan 23, 5.4, shared by staff and client events. */
  private async open(
    event: EventRef,
    kind: RoleKind,
    now: Date,
  ): Promise<
    | { ok: true; period: OpenPeriod }
    | {
        ok: false;
        reason:
          'SUBJECT_CLOSED' | 'RECORD_ARCHIVED' | 'PAYMENT_PROCESSING' | 'STALE';
      }
  > {
    const row = await this.prisma.billingCycle.findFirst({
      where: { id: event.subjectId, companyId: event.companyId },
      select: CHECK_SELECT,
    });
    if (
      row === null ||
      !OPEN_STATUSES.includes(row.status) ||
      !REMINDED_ENGAGEMENTS.includes(row.engagement.status)
    ) {
      return { ok: false, reason: 'SUBJECT_CLOSED' };
    }
    const outstanding = outstandingOf(row.amount, row.paidAmount);
    if (outstanding.lte(0)) return { ok: false, reason: 'SUBJECT_CLOSED' };
    if (row.engagement.deal.archivedAt !== null) {
      return { ok: false, reason: 'RECORD_ARCHIVED' };
    }
    const timeZone = row.company.timezone;
    const document =
      (await this.documents.forPeriods(row.companyId, [row.id])).get(row.id) ??
      null;
    if (document !== null && document.processing) {
      return { ok: false, reason: 'PAYMENT_PROCESSING' };
    }
    const dueDay = laterDay(dateOnly(row.dueDate), document?.dueOn ?? null);
    const dueAt = zonedToInstant(dueDay, '00:00', timeZone);
    if (dueAt === null) return { ok: false, reason: 'STALE' };
    // The plan the change feed made is the truth: this event must still be on it.
    const expected = fireTimes(
      event.rule,
      { dueAt, hasTime: false, timeZone },
      await this.daysOffOf(row.companyId, now),
      this.dayRange(kind),
      kind,
    );
    if (!expected.some((at) => at.getTime() === event.fireAt.getTime())) {
      return { ok: false, reason: 'STALE' };
    }
    return {
      ok: true,
      period: { row, timeZone, dueDay, dueAt, outstanding, document },
    };
  }

  async check(
    event: EventRef,
    recipient: Recipient,
    now: Date,
  ): Promise<CheckResult> {
    const opened = await this.open(event, roleKindOf(event.rule), now);
    if (!opened.ok) return opened;
    const { row, timeZone, dueDay, dueAt, outstanding } = opened.period;
    const deal = row.engagement.deal;
    const rule = event.rule;

    const role =
      rule.recipientRoles.includes('OWNER') && deal.ownerId === recipient.id
        ? 'OWNER'
        : rule.recipientRoles.includes('REPORTING_MANAGER') &&
            deal.owner.reportingManagerId === recipient.id
          ? 'REPORTING_MANAGER'
          : rule.recipientRoles.includes('ADMINS') &&
              (
                await this.users.billingAdminIds(
                  row.companyId,
                  REMINDER_ADMINS_MAX,
                )
              ).includes(recipient.id)
            ? 'ADMINS'
            : null;
    if (role === null) return { ok: false, reason: 'STALE' };
    if (
      !hasPermission(recipient.access, BILLING, 'view') ||
      !isInScope(recipient.access, BILLING, deal.ownerId)
    ) {
      return { ok: false, reason: 'NO_ACCESS' };
    }

    const today = companyDay(now, timeZone);
    if (today !== companyDay(event.fireAt, timeZone)) {
      return { ok: false, reason: 'LATE' };
    }
    const phase = phaseOf(dueDay, today);
    const item: CheckedItem = {
      eventId: event.id,
      role,
      timing: rule.timing,
      offsetDays: rule.offsetDays,
      grouped: rule.grouped,
      sortKey: dueAt.getTime(),
      label: 'Payment',
      time: null,
      line: staffLine({
        ownerName: role === 'OWNER' ? null : deal.owner.name,
        company: deal.account.name,
        period: periodText(
          dateOnly(row.periodStart),
          row.periodEnd === null ? null : dateOnly(row.periodEnd),
          row.engagement.billingInterval === 'ONE_TIME',
        ),
        outstanding: outstanding.toFixed(2),
        currency: row.currency,
        dueDay,
        daysLate: phase === 'OVERDUE' ? daysBetween(dueDay, today) : 0,
      }),
      assignee: { id: deal.ownerId, name: deal.owner.name },
      link: cycleLink(row.id),
      phase,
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

  async checkContact(
    event: EventRef,
    contact: ContactRecipient | null,
    now: Date,
  ): Promise<ClientCheckResult> {
    const opened = await this.open(event, 'CLIENT', now);
    if (!opened.ok) return opened;
    const { row, timeZone, dueDay, dueAt, outstanding, document } =
      opened.period;
    const deal = row.engagement.deal;

    if (
      contact === null ||
      contact.accountId !== row.engagement.accountId ||
      contact.archived ||
      contact.email === null ||
      !(
        await this.contacts.reminderContactIds(
          row.companyId,
          row.engagement.accountId,
          REMINDER_CLIENT_CONTACTS_MAX,
        )
      ).includes(contact.id)
    ) {
      return { ok: false, reason: 'STALE' };
    }
    // No proforma with a link was sent on an earlier day: the client has nothing to pay against.
    if (
      document === null ||
      document.linkUrl === null ||
      document.sentAt === null ||
      companyDay(document.sentAt, timeZone) >=
        companyDay(event.fireAt, timeZone)
    ) {
      return { ok: false, reason: 'NO_DOCUMENT' };
    }
    const today = companyDay(now, timeZone);
    if (today !== companyDay(event.fireAt, timeZone)) {
      return { ok: false, reason: 'LATE' };
    }
    const profile = await this.settings.companyProfile(row.companyId);
    const owner = deal.owner.isActive
      ? { id: deal.ownerId, email: deal.owner.email }
      : null;
    const item: ClientCheckedItem = {
      template: 'PAYMENT_REMINDER',
      eventId: event.id,
      sortKey: dueAt.getTime(),
      company: profile.legalName,
      companyEmail: profile.email,
      owner,
      block: clientBlock({
        phase: phaseOf(dueDay, today),
        proformaNumber: document.number,
        period: clientPeriodText(
          dateOnly(row.periodStart),
          row.periodEnd === null ? null : dateOnly(row.periodEnd),
          row.engagement.billingInterval === 'ONE_TIME',
        ),
        dueDay,
        outstanding: outstanding.toFixed(2),
        total: row.amount.toFixed(2),
        paidAmount: row.paidAmount.toFixed(2),
        currency: row.currency,
        link: document.linkUrl,
        canPay: document.payOnline,
        bank: document.bank,
      }),
    };
    return { ok: true, item };
  }

  renderForContact(items: ClientCheckedItem[]): ClientReminderMessage {
    return renderClientMessage(items);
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
        `[billing:paymentReminders] default days off company=${companyId}: ${describeSafeError(error)}`,
      );
      daysOff = DEFAULT_FOLLOW_UP_PLAN.daysOff;
    }
    this.daysOffCache.set(companyId, { daysOff, at: now.getTime() });
    return daysOff;
  }
}

/** `PAYMENT_DUE`: staff days up to the due day; the client schedule days 0 to 30. */
@Injectable()
export class PaymentDueResolver
  extends PaymentReminderResolver
  implements OnModuleInit
{
  readonly subject = 'PAYMENT_DUE' as const;
  readonly clientRole = 'CLIENT_BILLING_CONTACTS' as const;

  constructor(
    prisma: PrismaService,
    settings: SettingsService,
    users: UsersService,
    contacts: ContactsService,
    documents: PeriodDocumentRegistry,
    private readonly registry: ReminderRegistry,
  ) {
    super(prisma, settings, users, contacts, documents);
  }

  onModuleInit(): void {
    this.registry.register(this);
  }

  dayRange(kind: RoleKind): DayRange {
    switch (kind) {
      case 'CLIENT':
        return { min: 0, max: PAYMENT_REMINDER_LAST_DAY };
      case 'STAFF':
        return { min: -PAYMENT_REMINDER_LAST_DAY, max: 0 };
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }
}

/** `PAYMENT_OVERDUE`: staff days 1 to 30 after the due day; no client schedule. */
@Injectable()
export class PaymentOverdueResolver
  extends PaymentReminderResolver
  implements OnModuleInit
{
  readonly subject = 'PAYMENT_OVERDUE' as const;

  constructor(
    prisma: PrismaService,
    settings: SettingsService,
    users: UsersService,
    contacts: ContactsService,
    documents: PeriodDocumentRegistry,
    private readonly registry: ReminderRegistry,
  ) {
    super(prisma, settings, users, contacts, documents);
  }

  onModuleInit(): void {
    this.registry.register(this);
  }

  dayRange(kind: RoleKind): DayRange | null {
    switch (kind) {
      case 'CLIENT':
        return null;
      case 'STAFF':
        return { min: 1, max: PAYMENT_REMINDER_LAST_DAY };
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }
}
