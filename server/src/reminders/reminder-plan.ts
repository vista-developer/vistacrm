/**
 * The pure rules of reminder planning (plan 17, 5.3): fire times, the events
 * a subject should have, their keys, and the diff against what is stored.
 * Nothing here reads the database or the clock.
 */
import {
  REMINDER_LAST_DAY,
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
import type { DayRange, PlanFacts, RoleKind, RuleSpec } from './reminder.types';

const MINUTE_MS = 60_000;
const MAX_SKIP = 7;

/** The column that links an event to its subject, one per subject. */
export function subjectLink(
  subject: ReminderSubject,
  id: string,
): Pick<
  Prisma.ReminderEventUncheckedCreateInput,
  | 'followUpId'
  | 'quotationId'
  | 'billingCycleId'
  | 'serviceCycleId'
  | 'documentRequestId'
> {
  switch (subject) {
    case 'FOLLOW_UP_DUE':
      return { followUpId: id };
    case 'QUOTATION_EXPIRY':
    case 'QUOTATION_NO_RESPONSE':
      return { quotationId: id };
    case 'PAYMENT_DUE':
    case 'PAYMENT_OVERDUE':
      return { billingCycleId: id };
    case 'SERVICE_DUE':
    case 'SERVICE_OVERDUE':
      return { serviceCycleId: id };
    case 'DOCUMENT_REQUEST':
      return { documentRequestId: id };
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
    case 'PAYMENT_DUE':
    case 'PAYMENT_OVERDUE':
      return { subject, billingCycleId: id };
    case 'SERVICE_DUE':
    case 'SERVICE_OVERDUE':
      return { subject, serviceCycleId: id };
    case 'DOCUMENT_REQUEST':
      return { subject, documentRequestId: id };
    default: {
      const unreachable: never = subject;
      return unreachable;
    }
  }
}

/** The subject id an event row points at, or null for a row with no link. */
export function subjectIdOf(
  subject: ReminderSubject,
  row: {
    followUpId: string | null;
    quotationId: string | null;
    billingCycleId?: string | null;
    serviceCycleId?: string | null;
    documentRequestId?: string | null;
  },
): string | null {
  switch (subject) {
    case 'FOLLOW_UP_DUE':
      return row.followUpId;
    case 'QUOTATION_EXPIRY':
    case 'QUOTATION_NO_RESPONSE':
      return row.quotationId;
    case 'PAYMENT_DUE':
    case 'PAYMENT_OVERDUE':
      return row.billingCycleId ?? null;
    case 'SERVICE_DUE':
    case 'SERVICE_OVERDUE':
      return row.serviceCycleId ?? null;
    case 'DOCUMENT_REQUEST':
      return row.documentRequestId ?? null;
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
    case 'PAYMENT_DUE':
      return 'PAYMENT_DUE';
    case 'PAYMENT_OVERDUE':
      return 'PAYMENT_OVERDUE';
    case 'SERVICE_DUE':
      return 'SERVICE_DUE';
    case 'SERVICE_OVERDUE':
      return 'SERVICE_OVERDUE';
    case 'DOCUMENT_REQUEST':
      return 'DOCUMENT_REQUEST';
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
> &
  Partial<Pick<RuleSpec, 'offsetDaysList'>>;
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
    case 'DAYS_AT_TIME':
    case 'DAILY':
      // Several moments: use `fireTimes`.
      return null;
    default: {
      const unreachable: never = rule.timing;
      return unreachable;
    }
  }
}

/** A rule for the client's contacts rather than for a user. */
export function roleKindOf(rule: Pick<RuleSpec, 'recipientRoles'>): RoleKind {
  return rule.recipientRoles.some((role) => isClientRole(role))
    ? 'CLIENT'
    : 'STAFF';
}

/** The roles that name client contacts (plan 23, 5.9). */
export const CLIENT_RECIPIENT_ROLES: readonly string[] = [
  'CLIENT_BILLING_CONTACTS',
  'CLIENT_DOCUMENT_CONTACTS',
];

export function isClientRole(role: string): boolean {
  return CLIENT_RECIPIENT_ROLES.includes(role);
}

/**
 * Every moment the rule fires for a subject (plan 23, 5.5), in time order.
 * One element for `DAY_AT_TIME` and `BEFORE_TIME`, exactly what `fireTime`
 * gives. `DAYS_AT_TIME`: each listed day; a client day that is a day off moves
 * to the next working day, days that land together count once, and nothing is
 * ever later than the 30th day after the due day. `DAILY`: every working day
 * from `offsetDays` to the last day of `range`; days off are skipped, not moved.
 */
export function fireTimes(
  rule: TimingFields,
  facts: TimeFacts,
  daysOff: readonly number[],
  range: DayRange | null,
  kind: RoleKind = 'STAFF',
): Date[] {
  switch (rule.timing) {
    case 'DAY_AT_TIME':
    case 'BEFORE_TIME': {
      const single = fireTime(rule, facts, daysOff);
      return single === null ? [] : [single];
    }
    case 'DAYS_AT_TIME': {
      if (rule.sendTime === null || rule.sendTime === undefined) return [];
      const list = rule.offsetDaysList ?? [];
      const base = companyDay(facts.dueAt, facts.timeZone);
      const days = new Map<string, Date>();
      for (const offset of list) {
        let day = addLocalDays(base, offset);
        if (kind === 'CLIENT' || offset > 0) day = skipDaysOff(day, daysOff);
        if (dayOffset(base, day) > REMINDER_LAST_DAY) continue;
        const at = zonedToInstant(day, rule.sendTime, facts.timeZone);
        if (at !== null) days.set(day, at);
      }
      return [...days.values()].sort((a, b) => a.getTime() - b.getTime());
    }
    case 'DAILY': {
      if (
        rule.offsetDays === null ||
        rule.sendTime === null ||
        range === null
      ) {
        return [];
      }
      const base = companyDay(facts.dueAt, facts.timeZone);
      const last = Math.min(range.max, REMINDER_LAST_DAY);
      const out: Date[] = [];
      for (let offset = rule.offsetDays; offset <= last; offset += 1) {
        const day = addLocalDays(base, offset);
        if (daysOff.includes(isoWeekday(day))) continue;
        const at = zonedToInstant(day, rule.sendTime, facts.timeZone);
        if (at !== null) out.push(at);
      }
      return out;
    }
    default: {
      const unreachable: never = rule.timing;
      return unreachable;
    }
  }
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
function dayOffset(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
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
  /** The subject, or its group family. */
  subject: string;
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
  /** Null for an event to a client contact. */
  recipientId: string | null;
  contactId: string | null;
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
  /** The subject's day range per kind (plan 23, 5.5). */
  dayRange?: (kind: RoleKind) => DayRange | null;
  /** The subject's group family, when it has one. */
  groupFamily?: string;
}): DesiredEvent[] {
  const { facts } = input;
  if (facts === null) return [];
  const oldest = input.now.getTime() - REMINDER_PLAN_GRACE_MS;
  const byKey = new Map<string, DesiredEvent>();
  for (const rule of input.rules) {
    if (!rule.isActive) continue;
    // "Only for these services": an empty list is every service (plan 25, 5.9).
    const only = rule.serviceIds ?? [];
    if (
      only.length > 0 &&
      (facts.serviceId === undefined || !only.includes(facts.serviceId))
    ) {
      continue;
    }
    const kind = roleKindOf(rule);
    const times = fireTimes(
      rule,
      facts,
      input.daysOff,
      input.dayRange === undefined ? null : input.dayRange(kind),
      kind,
    ).filter((at) => at.getTime() >= oldest);
    if (times.length === 0) continue;
    // A holder is a user id, or `c:` and a contact id, so keys never collide.
    const holders = new Map<
      string,
      { user: string | null; contact: string | null }
    >();
    for (const role of rule.recipientRoles) {
      const ids = facts.recipients[role] ?? [];
      for (const id of ids) {
        if (isClientRole(role)) {
          holders.set(`c:${id}`, { user: null, contact: id });
        } else {
          holders.set(id, { user: id, contact: null });
        }
      }
    }
    for (const fireAt of times) {
      for (const [holder, who] of holders) {
        for (const channel of rule.channels) {
          const dedupeKey = dedupeKeyOf({
            subject: input.subject,
            subjectId: input.subjectId,
            ruleId: rule.id,
            ruleVersion: rule.version,
            recipientId: holder,
            channel,
            fireAt,
          });
          byKey.set(dedupeKey, {
            ruleId: rule.id,
            ruleVersion: rule.version,
            recipientId: who.user,
            contactId: who.contact,
            channel,
            fireAt,
            groupKey:
              rule.grouped && rule.timing !== 'BEFORE_TIME'
                ? groupKeyOf({
                    subject: input.groupFamily ?? input.subject,
                    recipientId: holder,
                    channel,
                    fireAt,
                  })
                : null,
            dedupeKey,
          });
        }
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
