import { Injectable, type OnModuleInit } from '@nestjs/common';
import { companyClock, companyDay } from '../common/company-time';
import type { ReassignEntity } from '../common/constants';
import type { Prisma, ReminderChannel } from '../generated/prisma/client';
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
import { canSeeFollowUp, recordVisible } from './follow-up-access';
import {
  clock12,
  entityLabel,
  HIDDEN_RECORD,
  itemLine,
  recordPath,
  renderFollowUpMessage,
  typeLabel,
} from './follow-up-reminder-text';

const MINUTE_MS = 60_000;
/** How long the days off of a company are remembered between checks. */
const DAYS_OFF_TTL_MS = MINUTE_MS;

const CHECK_SELECT = {
  id: true,
  companyId: true,
  type: true,
  title: true,
  dueAt: true,
  allDay: true,
  status: true,
  assigneeId: true,
  leadId: true,
  accountId: true,
  contactId: true,
  dealId: true,
  assignee: { select: { name: true, reportingManagerId: true } },
  company: { select: { timezone: true } },
  lead: { select: { name: true, ownerId: true, archivedAt: true } },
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

type CheckRow = Prisma.FollowUpGetPayload<{ select: typeof CHECK_SELECT }>;

type RecordRef = {
  entity: ReassignEntity;
  id: string;
  name: string;
  ownerId: string;
  archived: boolean;
};

function recordOf(row: CheckRow): RecordRef | null {
  if (row.leadId !== null && row.lead !== null) {
    return {
      entity: 'LEADS',
      id: row.leadId,
      name: row.lead.name,
      ownerId: row.lead.ownerId,
      archived: row.lead.archivedAt !== null,
    };
  }
  if (row.dealId !== null && row.deal !== null) {
    return {
      entity: 'DEALS',
      id: row.dealId,
      name: row.deal.title,
      ownerId: row.deal.ownerId,
      archived: row.deal.archivedAt !== null,
    };
  }
  if (row.contactId !== null && row.contact !== null) {
    return {
      entity: 'CONTACTS',
      id: row.contactId,
      name: row.contact.lastName
        ? `${row.contact.firstName} ${row.contact.lastName}`
        : row.contact.firstName,
      ownerId: row.contact.ownerId,
      archived: row.contact.archivedAt !== null,
    };
  }
  if (row.accountId !== null && row.account !== null) {
    return {
      entity: 'ACCOUNTS',
      id: row.accountId,
      name: row.account.name,
      ownerId: row.account.ownerId,
      archived: row.account.archivedAt !== null,
    };
  }
  return null;
}

/**
 * The `FOLLOW_UP_DUE` subject (plan 17, 5.2). The only code that reads
 * follow-ups for reminders. Only `OPEN` follow-ups are reminded.
 */
@Injectable()
export class FollowUpReminderResolver
  implements ReminderResolver, OnModuleInit
{
  readonly subject = 'FOLLOW_UP_DUE' as const;
  readonly recipientRoles = ['ASSIGNEE', 'REPORTING_MANAGER'] as const;
  readonly hasOwnTime = true;

  private readonly daysOffCache = new Map<
    string,
    { daysOff: readonly number[]; at: number }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly registry: ReminderRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async changedSince(
    since: Date,
    after: string | null,
    limit: number,
  ): Promise<ChangedSubject[]> {
    const rows = await this.prisma.followUp.findMany({
      where: {
        updatedAt: { gte: since },
        ...(after === null ? {} : { id: { gt: after } }),
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true, updatedAt: true },
    });
    return rows.map((row) => ({ id: row.id, changedAt: row.updatedAt }));
  }

  async openIds(
    companyId: string,
    after: string | null,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.followUp.findMany({
      where: {
        companyId,
        status: 'OPEN',
        ...(after === null ? {} : { id: { gt: after } }),
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async planFacts(id: string): Promise<PlanFacts | null> {
    const row = await this.prisma.followUp.findFirst({
      where: { id, status: 'OPEN' },
      select: {
        companyId: true,
        dueAt: true,
        allDay: true,
        assigneeId: true,
        assignee: { select: { reportingManagerId: true } },
        company: { select: { timezone: true } },
      },
    });
    if (row === null) return null;
    const manager = row.assignee.reportingManagerId;
    return {
      companyId: row.companyId,
      timeZone: row.company.timezone,
      dueAt: row.dueAt,
      hasTime: !row.allDay,
      recipients: {
        ASSIGNEE: [row.assigneeId],
        ...(manager === null ? {} : { REPORTING_MANAGER: [manager] }),
      },
    };
  }

  async check(
    event: EventRef,
    recipient: Recipient,
    now: Date,
  ): Promise<CheckResult> {
    const row = await this.prisma.followUp.findFirst({
      where: { id: event.subjectId, companyId: event.companyId },
      select: CHECK_SELECT,
    });
    if (row === null || row.status !== 'OPEN') {
      return { ok: false, reason: 'SUBJECT_CLOSED' };
    }

    // The plan the change feed made is the truth: this event must still be on it.
    const rule = event.rule;
    const role =
      rule.recipientRoles.includes('ASSIGNEE') &&
      row.assigneeId === recipient.id
        ? 'ASSIGNEE'
        : rule.recipientRoles.includes('REPORTING_MANAGER') &&
            row.assignee.reportingManagerId === recipient.id
          ? 'REPORTING_MANAGER'
          : null;
    if (role === null) return { ok: false, reason: 'STALE' };
    const timeZone = row.company.timezone;
    const daysOff = await this.daysOffOf(row.companyId, now);
    const expected = fireTimes(
      rule,
      { dueAt: row.dueAt, hasTime: !row.allDay, timeZone },
      daysOff,
      null,
    );
    if (!expected.some((at) => at.getTime() === event.fireAt.getTime())) {
      return { ok: false, reason: 'STALE' };
    }

    const record = recordOf(row);
    if (record === null || record.archived) {
      return { ok: false, reason: 'RECORD_ARCHIVED' };
    }
    const visible = recordVisible(
      recipient.access,
      record.entity,
      record.ownerId,
    );
    if (
      !canSeeFollowUp(recipient.access, {
        assigneeId: row.assigneeId,
        recordVisible: visible,
      })
    ) {
      return { ok: false, reason: 'NO_ACCESS' };
    }

    switch (rule.timing) {
      case 'BEFORE_TIME':
        if (now.getTime() >= row.dueAt.getTime()) {
          return { ok: false, reason: 'LATE' };
        }
        break;
      case 'DAY_AT_TIME':
        if (companyDay(now, timeZone) !== companyDay(event.fireAt, timeZone)) {
          return { ok: false, reason: 'LATE' };
        }
        break;
      case 'DAYS_AT_TIME':
      case 'DAILY':
        // Payment timings: a follow-up rule never has them.
        return { ok: false, reason: 'STALE' };
      default: {
        const unreachable: never = rule.timing;
        return unreachable;
      }
    }

    const time = row.allDay ? null : clock12(companyClock(row.dueAt, timeZone));
    const label = typeLabel(row.type);
    const item: CheckedItem = {
      eventId: event.id,
      role,
      timing: rule.timing,
      offsetDays: rule.offsetDays,
      grouped: rule.grouped,
      sortKey: row.dueAt.getTime(),
      label,
      time,
      line: itemLine({
        role,
        assigneeName: row.assignee.name,
        label,
        title: row.title,
        record: visible
          ? `${entityLabel(record.entity)} ${record.name}`
          : HIDDEN_RECORD,
        time,
      }),
      assignee: { id: row.assigneeId, name: row.assignee.name },
      link: visible ? recordPath(record.entity, record.id) : null,
    };
    return { ok: true, item };
  }

  render(
    items: CheckedItem[],
    _recipient: Recipient,
    channel: ReminderChannel,
  ): ReminderMessage {
    return renderFollowUpMessage(items, channel);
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
    } catch {
      // The settings service has already logged the invalid value.
      daysOff = DEFAULT_FOLLOW_UP_PLAN.daysOff;
    }
    this.daysOffCache.set(companyId, { daysOff, at: now.getTime() });
    return daysOff;
  }
}
