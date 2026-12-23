import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import { companyDay, zonedToInstant } from '../common/company-time';
import { describeError } from '../common/errors/describe-error';
import {
  PermissionModule,
  Prisma,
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
  EventRef,
  PlanFacts,
  Recipient,
  ReminderMessage,
  ReminderResolver,
} from '../reminders/reminder.types';
import { DEFAULT_FOLLOW_UP_PLAN } from '../settings/follow-up-plan';
import { SettingsService } from '../settings/settings.service';
import {
  quotationLine,
  renderQuotationMessage,
  type QuotationReminderKind,
} from './quotation-reminder-text';

const DAY_MS = 86_400_000;

const CHECK_SELECT = {
  id: true,
  companyId: true,
  number: true,
  version: true,
  status: true,
  currency: true,
  total: true,
  validUntil: true,
  sentAt: true,
  deal: {
    select: {
      title: true,
      ownerId: true,
      archivedAt: true,
      stage: { select: { type: true } },
      owner: { select: { name: true, reportingManagerId: true } },
    },
  },
  company: { select: { timezone: true } },
} satisfies Prisma.QuotationSelect;

function wholeDaysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.max(Math.round((b - a) / DAY_MS), 0);
}

/**
 * The shared half of the two quotation subjects (plan 19, 5.7): the same open
 * set, change feed, recipients and checks. They differ in the anchor (the
 * valid-until day or the sending moment) and in the words.
 */
abstract class QuotationReminderResolver implements ReminderResolver {
  abstract readonly subject: ReminderSubject;
  abstract readonly minOffsetDays?: number;
  protected abstract readonly kind: QuotationReminderKind;
  readonly recipientRoles = ['OWNER', 'REPORTING_MANAGER'] as const;
  readonly hasOwnTime = false;

  protected readonly logger = new Logger(QuotationReminderResolver.name);

  constructor(
    protected readonly prisma: PrismaService,
    protected readonly settings: SettingsService,
    private readonly registry: ReminderRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  /** The moment the offset days count from. */
  protected abstract anchor(
    row: { validUntil: Date; sentAt: Date | null },
    timeZone: string,
  ): Date | null;

  /** A quotation changed, or its deal did (a reassignment changes the owner). */
  async changedSince(
    since: Date,
    after: string | null,
    limit: number,
  ): Promise<ChangedSubject[]> {
    const rows = await this.prisma.quotation.findMany({
      where: {
        OR: [
          { updatedAt: { gte: since } },
          { deal: { updatedAt: { gte: since } } },
        ],
        ...(after === null ? {} : { id: { gt: after } }),
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: {
        id: true,
        updatedAt: true,
        deal: { select: { updatedAt: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      changedAt:
        row.updatedAt.getTime() >= row.deal.updatedAt.getTime()
          ? row.updatedAt
          : row.deal.updatedAt,
    }));
  }

  async openIds(
    companyId: string,
    after: string | null,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.quotation.findMany({
      where: {
        companyId,
        status: 'SENT',
        deal: { archivedAt: null, stage: { type: 'OPEN' } },
        ...(after === null ? {} : { id: { gt: after } }),
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async planFacts(id: string): Promise<PlanFacts | null> {
    const row = await this.prisma.quotation.findFirst({
      where: {
        id,
        status: 'SENT',
        deal: { archivedAt: null, stage: { type: 'OPEN' } },
      },
      select: CHECK_SELECT,
    });
    if (row === null) return null;
    const timeZone = row.company.timezone;
    const dueAt = this.anchor(row, timeZone);
    if (dueAt === null) return null;
    const manager = row.deal.owner.reportingManagerId;
    return {
      companyId: row.companyId,
      timeZone,
      dueAt,
      hasTime: false,
      recipients: {
        OWNER: [row.deal.ownerId],
        ...(manager === null ? {} : { REPORTING_MANAGER: [manager] }),
      },
    };
  }

  async check(
    event: EventRef,
    recipient: Recipient,
    now: Date,
  ): Promise<CheckResult> {
    const row = await this.prisma.quotation.findFirst({
      where: { id: event.subjectId, companyId: event.companyId },
      select: CHECK_SELECT,
    });
    if (row === null || row.status !== 'SENT') {
      return { ok: false, reason: 'SUBJECT_CLOSED' };
    }
    if (row.deal.archivedAt !== null) {
      return { ok: false, reason: 'RECORD_ARCHIVED' };
    }
    if (row.deal.stage.type !== 'OPEN') {
      return { ok: false, reason: 'SUBJECT_CLOSED' };
    }

    const rule = event.rule;
    const role =
      rule.recipientRoles.includes('OWNER') && row.deal.ownerId === recipient.id
        ? 'OWNER'
        : rule.recipientRoles.includes('REPORTING_MANAGER') &&
            row.deal.owner.reportingManagerId === recipient.id
          ? 'REPORTING_MANAGER'
          : null;
    if (role === null) return { ok: false, reason: 'STALE' };

    const timeZone = row.company.timezone;
    const dueAt = this.anchor(row, timeZone);
    if (dueAt === null) return { ok: false, reason: 'STALE' };
    const expected = fireTimes(
      rule,
      { dueAt, hasTime: false, timeZone },
      await this.daysOffOf(row.companyId),
      null,
    );
    if (!expected.some((at) => at.getTime() === event.fireAt.getTime())) {
      return { ok: false, reason: 'STALE' };
    }

    // The recipient sees what they could open: QUOTATIONS view, deal owner in scope.
    if (
      !hasPermission(recipient.access, PermissionModule.QUOTATIONS, 'view') ||
      !isInScope(
        recipient.access,
        PermissionModule.QUOTATIONS,
        row.deal.ownerId,
      )
    ) {
      return { ok: false, reason: 'NO_ACCESS' };
    }

    const today = companyDay(now, timeZone);
    if (today !== companyDay(event.fireAt, timeZone)) {
      return { ok: false, reason: 'LATE' };
    }
    if (this.kind === 'EXPIRY' && today > companyDay(dueAt, timeZone)) {
      return { ok: false, reason: 'LATE' };
    }

    const sentDaysAgo =
      this.kind === 'NO_RESPONSE' && row.sentAt !== null
        ? wholeDaysBetween(companyDay(row.sentAt, timeZone), today)
        : null;
    const item: CheckedItem = {
      eventId: event.id,
      role,
      timing: rule.timing,
      offsetDays: rule.offsetDays,
      grouped: rule.grouped,
      sortKey: dueAt.getTime(),
      label: 'Quotation',
      time: null,
      line: quotationLine({
        role,
        ownerName: row.deal.owner.name,
        number: row.number,
        version: row.version,
        dealTitle: row.deal.title,
        total: row.total.toFixed(2),
        currency: row.currency,
        sentDaysAgo,
      }),
      assignee: { id: row.deal.ownerId, name: row.deal.owner.name },
      link: `/quotations/${row.id}`,
    };
    return { ok: true, item };
  }

  render(
    items: CheckedItem[],
    _recipient: Recipient,
    channel: ReminderChannel,
  ): ReminderMessage {
    return renderQuotationMessage(this.kind, items, channel);
  }

  /** Days off of the company; the settings service has logged an invalid value. */
  private async daysOffOf(companyId: string): Promise<readonly number[]> {
    try {
      return (await this.settings.followUpPlan(companyId)).daysOff;
    } catch (error) {
      this.logger.warn(
        `[quotations:reminders] default days off company=${companyId}: ${describeError(error)}`,
      );
      return DEFAULT_FOLLOW_UP_PLAN.daysOff;
    }
  }
}

/** `QUOTATION_EXPIRY`: counted from the valid-until day (before allowed). */
@Injectable()
export class QuotationExpiryResolver
  extends QuotationReminderResolver
  implements OnModuleInit
{
  readonly subject = 'QUOTATION_EXPIRY' as const;
  readonly minOffsetDays = undefined;
  protected readonly kind = 'EXPIRY' as const;

  constructor(
    prisma: PrismaService,
    settings: SettingsService,
    registry: ReminderRegistry,
  ) {
    super(prisma, settings, registry);
  }

  protected anchor(row: { validUntil: Date }, timeZone: string): Date | null {
    return zonedToInstant(
      row.validUntil.toISOString().slice(0, 10),
      '00:00',
      timeZone,
    );
  }
}

/** `QUOTATION_NO_RESPONSE`: counted from the sending day, one day or more after. */
@Injectable()
export class QuotationNoResponseResolver
  extends QuotationReminderResolver
  implements OnModuleInit
{
  readonly subject = 'QUOTATION_NO_RESPONSE' as const;
  readonly minOffsetDays = 1;
  protected readonly kind = 'NO_RESPONSE' as const;

  constructor(
    prisma: PrismaService,
    settings: SettingsService,
    registry: ReminderRegistry,
  ) {
    super(prisma, settings, registry);
  }

  protected anchor(row: { sentAt: Date | null }): Date | null {
    return row.sentAt;
  }
}
