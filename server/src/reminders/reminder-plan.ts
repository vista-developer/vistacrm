/**
 * The pure rules of reminder planning (plan 17, 5.3): fire times, the events
 * a subject should have, their keys, and the diff against what is stored.
 * Nothing here reads the database or the clock.
 */
import {
  REMINDER_LAST_ERROR_MAX_LENGTH,
  REMINDER_MAX_ATTEMPTS,
  REMINDER_PLAN_GRACE_MS,
  REMINDER_RETRY_BASE_MS,
  REMINDER_RETRY_MAX_MS,
} from '../common/constants';
import {
  addLocalDays,
  companyDay,
  isoWeekday,
  zonedToInstant,
} from '../common/company-time';
import type {
  NotificationKind,
  Prisma,
  ReminderChannel,
  ReminderEventStatus,
  ReminderSubject,
} from '../generated/prisma/client';
import type { PlanFacts, RuleSpec } from './reminder.types';

const MINUTE_MS = 60_000;
const MAX_SKIP = 7;

/** The column that links an event to its subject, one per subject. */
export function subjectLink(
  subject: ReminderSubject,
  id: string,
): Pick<
  Prisma.ReminderEventUncheckedCreateInput,
  'followUpId' | 'quotationId'
> {
  switch (subject) {
    case 'FOLLOW_UP_DUE':
      return { followUpId: id };
    case 'QUOTATION_EXPIRY':
    case 'QUOTATION_NO_RESPONSE':
      return { quotationId: id };
    default: {
      const unreachable: never = subject;
      return unreachable;
    }
  }
}

export function subjectWhere(
  subject: ReminderSubject,
  id: string,
): Prisma.ReminderEventWhereInput {
  switch (subject) {
    case 'FOLLOW_UP_DUE':
      return { subject, followUpId: id };
    case 'QUOTATION_EXPIRY':
    case 'QUOTATION_NO_RESPONSE':
      return { subject, quotationId: id };
    default: {
      const unreachable: never = subject;
      return unreachable;
    }
  }
}

/** The subject id an event row points at, or null for a row with no link. */
export function subjectIdOf(
  subject: ReminderSubject,
  row: { followUpId: string | null; quotationId: string | null },
): string | null {
  switch (subject) {
    case 'FOLLOW_UP_DUE':
      return row.followUpId;
    case 'QUOTATION_EXPIRY':
    case 'QUOTATION_NO_RESPONSE':
      return row.quotationId;
    default: {
      const unreachable: never = subject;
      return unreachable;
    }
  }
}

export function notificationKindFor(
  subject: ReminderSubject,
): NotificationKind {
  switch (subject) {
    case 'FOLLOW_UP_DUE':
      return 'FOLLOW_UP_DUE';
    case 'QUOTATION_EXPIRY':
      return 'QUOTATION_EXPIRY';
    case 'QUOTATION_NO_RESPONSE':
      return 'QUOTATION_NO_RESPONSE';
    default: {
      const unreachable: never = subject;
      return unreachable;
    }
  }
}

function skipDaysOff(day: string, daysOff: readonly number[]): string {
  let moved = day;
  for (let i = 0; i < MAX_SKIP && daysOff.includes(isoWeekday(moved)); i += 1) {
    moved = addLocalDays(moved, 1);
  }
  return moved;
}

type TimingFields = Pick<
  RuleSpec,
  'timing' | 'offsetDays' | 'sendTime' | 'minutesBefore'
>;
type TimeFacts = Pick<PlanFacts, 'dueAt' | 'hasTime' | 'timeZone'>;

/**
 * When the rule fires for a subject, or null when it never does. A day after
 * the due day that is a day off waits for the next working day; the due day
 * and the days before it do not move (someone chose that date).
 */
export function fireTime(
  rule: TimingFields,
  facts: TimeFacts,
  daysOff: readonly number[],
): Date | null {
  switch (rule.timing) {
    case 'DAY_AT_TIME': {
      if (rule.offsetDays === null || rule.sendTime === null) return null;
      let day = addLocalDays(
        companyDay(facts.dueAt, facts.timeZone),
        rule.offsetDays,
      );
      if (rule.offsetDays > 0) day = skipDaysOff(day, daysOff);
      return zonedToInstant(day, rule.sendTime, facts.timeZone);
    }
    case 'BEFORE_TIME': {
      if (!facts.hasTime || rule.minutesBefore === null) return null;
      return new Date(facts.dueAt.getTime() - rule.minutesBefore * MINUTE_MS);
    }
    default: {
      const unreachable: never = rule.timing;
      return unreachable;
    }
  }
}

export function dedupeKeyOf(input: {
  subject: ReminderSubject;
  subjectId: string;
  ruleId: string;
  ruleVersion: number;
  recipientId: string;
  channel: ReminderChannel;
  fireAt: Date;
}): string {
  return [
    input.subject,
    input.subjectId,
    input.ruleId,
    `v${input.ruleVersion}`,
    input.recipientId,
    input.channel,
    input.fireAt.toISOString(),
  ].join(':');
}

export function groupKeyOf(input: {
  subject: ReminderSubject;
  recipientId: string;
  channel: ReminderChannel;
  fireAt: Date;
}): string {
  return [
    input.subject,
    input.recipientId,
    input.channel,
    input.fireAt.toISOString(),
  ].join(':');
}

export type DesiredEvent = {
  ruleId: string;
  ruleVersion: number;
  recipientId: string;
  channel: ReminderChannel;
  fireAt: Date;
  groupKey: string | null;
  dedupeKey: string;
};

/**
 * The events one subject should have: for each active rule, each distinct
 * recipient its roles give, and each channel, one event, unless the moment has
 * passed by more than the grace period. No facts means no events.
 */
export function desiredEvents(input: {
  subject: ReminderSubject;
  subjectId: string;
  facts: PlanFacts | null;
  rules: readonly RuleSpec[];
  daysOff: readonly number[];
  now: Date;
}): DesiredEvent[] {
  const { facts } = input;
  if (facts === null) return [];
  const oldest = input.now.getTime() - REMINDER_PLAN_GRACE_MS;
  const byKey = new Map<string, DesiredEvent>();
  for (const rule of input.rules) {
    if (!rule.isActive) continue;
    const fireAt = fireTime(rule, facts, input.daysOff);
    if (fireAt === null || fireAt.getTime() < oldest) continue;
    const recipients = new Set<string>();
    for (const role of rule.recipientRoles) {
      const id = facts.recipients[role];
      if (id !== undefined) recipients.add(id);
    }
    for (const recipientId of recipients) {
      for (const channel of rule.channels) {
        const dedupeKey = dedupeKeyOf({
          subject: input.subject,
          subjectId: input.subjectId,
          ruleId: rule.id,
          ruleVersion: rule.version,
          recipientId,
          channel,
          fireAt,
        });
        byKey.set(dedupeKey, {
          ruleId: rule.id,
          ruleVersion: rule.version,
          recipientId,
          channel,
          fireAt,
          groupKey:
            rule.grouped && rule.timing === 'DAY_AT_TIME'
              ? groupKeyOf({
                  subject: input.subject,
                  recipientId,
                  channel,
                  fireAt,
                })
              : null,
          dedupeKey,
        });
      }
    }
  }
  return [...byKey.values()];
}

export type StoredEvent = {
  id: string;
  dedupeKey: string;
  status: ReminderEventStatus;
  attempts: number;
};

export type PlanDiff = { deleteIds: string[]; insert: DesiredEvent[] };

/**
 * What to change so the stored events match the desired ones. Only a
 * `PENDING` event nobody has taken (`attempts = 0`) is ever removed; sent,
 * skipped, failed and taken ones stay. A key that exists in any status is
 * never inserted again, so a sent reminder never goes twice.
 */
export function diffEvents(
  stored: readonly StoredEvent[],
  desired: readonly DesiredEvent[],
): PlanDiff {
  const wanted = new Set(desired.map((event) => event.dedupeKey));
  const known = new Set(stored.map((event) => event.dedupeKey));
  return {
    deleteIds: stored
      .filter(
        (event) =>
          event.status === 'PENDING' &&
          event.attempts === 0 &&
          !wanted.has(event.dedupeKey),
      )
      .map((event) => event.id),
    insert: desired.filter((event) => !known.has(event.dedupeKey)),
  };
}

/** The wait before the next try: one minute, doubling, at most an hour. */
export function retryDelayMs(attempts: number): number {
  const exponent = Math.max(Math.trunc(attempts), 1) - 1;
  return Math.min(
    REMINDER_RETRY_BASE_MS * 2 ** exponent,
    REMINDER_RETRY_MAX_MS,
  );
}

export type RetryOutcome =
  { status: 'PENDING'; nextAttemptAt: Date } | { status: 'FAILED' };

/** After a failed try: back off, or give up on the last attempt. */
export function afterFailure(attempts: number, now: Date): RetryOutcome {
  if (attempts >= REMINDER_MAX_ATTEMPTS) return { status: 'FAILED' };
  return {
    status: 'PENDING',
    nextAttemptAt: new Date(now.getTime() + retryDelayMs(attempts)),
  };
}

export function shortError(text: string): string {
  return text.length <= REMINDER_LAST_ERROR_MAX_LENGTH
    ? text
    : text.slice(0, REMINDER_LAST_ERROR_MAX_LENGTH);
}
