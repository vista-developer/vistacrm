/**
 * The field rules of a reminder rule (plan 17, section 4), pure so they can be
 * tested without a database. They run on the whole rule: on update, the
 * stored rule with the changes applied.
 */
import {
  REMINDER_DAYS_LIST_MAX,
  REMINDER_LAST_DAY,
  REMINDER_SERVICE_FILTER_MAX,
} from '../common/constants';
import { fieldError } from '../common/errors/field-error';
import type {
  ReminderChannel,
  ReminderRecipientRole,
  ReminderSubject,
  ReminderTiming,
} from '../generated/prisma/client';
import { isClientRole } from './reminder-plan';
import type {
  DayRange,
  ReminderResolver,
  ReminderSubjectFacts,
} from './reminder.types';

export const MSG_NOT_USED = 'Not used for this kind of reminder';
export const MSG_REQUIRED = 'This is required';
export const MSG_NO_OWN_TIME = 'This subject has no time of its own';
export const MSG_ROLE_UNSUPPORTED = "This reminder can't go to that person";
export const MSG_NOT_GROUPED = 'Only a reminder on a set day can be grouped';
export const MSG_SUBJECT_UNAVAILABLE = 'This kind of reminder is not available';
export const MSG_OFFSET_TOO_SMALL = (min: number): string =>
  `Choose ${min} day${min === 1 ? '' : 's'} or more after sending`;

export const MSG_TIMING_UNAVAILABLE = "This reminder can't use that timing";
export const MSG_USE_SPECIFIC_DAYS =
  'Choose "On specific days" or "Every day" for this reminder';
export const MSG_DAYS_TOO_MANY = `Choose up to ${REMINDER_DAYS_LIST_MAX} days`;
export const MSG_DAYS_DUPLICATE = 'Choose each day once';
export const MSG_DAYS_OUT_DUE =
  'Choose the due day or earlier. Use Payments overdue for later days';
export const MSG_DAYS_OUT_OVERDUE = `Choose 1 to ${REMINDER_LAST_DAY} days after the due day`;
export const MSG_DAYS_OUT_CLIENT = `Choose the due day up to ${REMINDER_LAST_DAY} days late`;
export const MSG_CLIENT_ONLY_ROLE =
  'The client gets its own reminder. Add a second one for your team';
export const MSG_CLIENT_EMAIL_ONLY = 'Clients are reminded by email only';
export const MSG_CLIENT_ELSEWHERE =
  "Set the client's reminders under Reminders to the client";
export const MSG_CLIENT_GROUPED = 'Clients always get one email per day';
export const MSG_SERVICE_UNKNOWN = 'Choose services from the catalog';
export const MSG_DAILY_ROLES =
  'Every day can go to the person doing the work and their manager. Choose specific days for admins';
export const MSG_CLIENT_SECOND =
  'The client already has a reminder schedule. Change that one instead';
export const MSG_CLIENT_SECOND_DOCUMENTS =
  'The client already has a documents reminder schedule. Change that one instead';
export const MSG_DOCUMENTS_ELSEWHERE =
  "Set the client's document reminders under Asking clients for documents";

/** The words for "this subject already has its one client schedule". */
export function clientSecondMessage(subject: ReminderSubject): string {
  return subject === 'DOCUMENT_REQUEST'
    ? MSG_CLIENT_SECOND_DOCUMENTS
    : MSG_CLIENT_SECOND;
}

export type RuleFields = {
  timing: ReminderTiming;
  offsetDays: number | null;
  sendTime: string | null;
  minutesBefore: number | null;
  /** DAYS_AT_TIME: the days, sorted. Empty otherwise. */
  offsetDaysList: number[];
  channels: ReminderChannel[];
  recipientRoles: ReminderRecipientRole[];
  grouped: boolean;
  isActive: boolean;
  /** Service subjects only; absent = every service (plan 25). */
  serviceIds?: string[];
};

/** Which fields a request carried: only the keys that were sent. */
export type SentFields = Partial<{
  timing: unknown;
  offsetDays: unknown;
  sendTime: unknown;
  minutesBefore: unknown;
  offsetDaysList: unknown;
  grouped: unknown;
  serviceIds: unknown;
}>;

const CHANNEL_ORDER: readonly ReminderChannel[] = ['IN_APP', 'EMAIL'];
const ROLE_ORDER: readonly ReminderRecipientRole[] = [
  'ASSIGNEE',
  'OWNER',
  'REPORTING_MANAGER',
  'ADMINS',
  'CLIENT_BILLING_CONTACTS',
  'CLIENT_DOCUMENT_CONTACTS',
];

/** A stable order, so the same set is always stored and compared the same way. */
export function orderedChannels(
  channels: readonly ReminderChannel[],
): ReminderChannel[] {
  return CHANNEL_ORDER.filter((channel) => channels.includes(channel));
}

export function orderedRoles(
  roles: readonly ReminderRecipientRole[],
): ReminderRecipientRole[] {
  return ROLE_ORDER.filter((role) => roles.includes(role));
}

/** What the subject's resolver offers, as the checks need it. */
export type RuleSupports = {
  subject?: ReminderSubject;
  hasOwnTime: boolean;
  recipientRoles: readonly ReminderRecipientRole[];
  /** The smallest `offsetDays` a day rule may have, when the subject sets one. */
  minOffsetDays?: number | undefined;
  /** Default: DAY_AT_TIME, and BEFORE_TIME with its own time. */
  timings?: readonly ReminderTiming[] | undefined;
  staffDays?: DayRange | undefined;
  clientDays?: DayRange | null | undefined;
  /** The subject's rules may be limited to some services. */
  serviceFilter?: boolean | undefined;
  /** The roles allowed with DAILY. Absent: all. */
  dailyRoles?: readonly ReminderRecipientRole[] | undefined;
  /** The one client role of the subject. Absent: the billing one when it has client days. */
  clientRole?: ReminderRecipientRole | null | undefined;
  /** The subject's own words for a day out of range. */
  dayMessage?: ((kind: 'STAFF' | 'CLIENT') => string) | undefined;
};

/** The facts of a subject, from its resolver (plan 23, 4.3). */
export function subjectFactsOf(
  resolver: Pick<
    ReminderResolver,
    | 'subject'
    | 'recipientRoles'
    | 'hasOwnTime'
    | 'minOffsetDays'
    | 'timings'
    | 'dayRange'
    | 'serviceFilter'
    | 'dailyRoles'
    | 'clientRole'
  >,
): ReminderSubjectFacts {
  const timings: ReminderTiming[] = [
    ...(resolver.timings ??
      (resolver.hasOwnTime
        ? (['DAY_AT_TIME', 'BEFORE_TIME'] as const)
        : (['DAY_AT_TIME'] as const))),
  ];
  const clientDays = resolver.dayRange?.('CLIENT') ?? null;
  return {
    subject: resolver.subject,
    timings,
    recipientRoles: [...resolver.recipientRoles],
    hasOwnTime: resolver.hasOwnTime,
    staffDays: resolver.dayRange?.('STAFF') ?? {
      min: resolver.minOffsetDays ?? -REMINDER_LAST_DAY,
      max: REMINDER_LAST_DAY,
    },
    clientDays,
    serviceFilter: resolver.serviceFilter ?? false,
    dailyRoles: [...(resolver.dailyRoles ?? resolver.recipientRoles)],
    clientRole: clientDays === null ? null : (resolver.clientRole ?? null),
  };
}

/** What `assertRuleFields` needs from a resolver: its facts and its own day words. */
export function supportsOf(
  resolver: Parameters<typeof subjectFactsOf>[0] &
    Pick<ReminderResolver, 'dayMessage'>,
): RuleSupports {
  const own = resolver.dayMessage?.bind(resolver);
  return {
    ...subjectFactsOf(resolver),
    dayMessage: own,
  };
}

function isPaymentTimings(timings: readonly ReminderTiming[]): boolean {
  return timings.includes('DAYS_AT_TIME') || timings.includes('DAILY');
}

function dayMessage(kind: 'STAFF' | 'CLIENT', supports: RuleSupports): string {
  if (supports.dayMessage !== undefined) return supports.dayMessage(kind);
  const subject = supports.subject;
  if (kind === 'CLIENT') return MSG_DAYS_OUT_CLIENT;
  return subject === 'PAYMENT_OVERDUE'
    ? MSG_DAYS_OUT_OVERDUE
    : MSG_DAYS_OUT_DUE;
}

/**
 * Throws a 400 on the first field that does not fit. `supports` is what the
 * subject's resolver offers.
 */
export function assertRuleFields(
  rule: RuleFields,
  sent: SentFields,
  supports: RuleSupports,
): void {
  const timings: readonly ReminderTiming[] =
    supports.timings ??
    (supports.hasOwnTime ? ['DAY_AT_TIME', 'BEFORE_TIME'] : ['DAY_AT_TIME']);
  const payment = isPaymentTimings(timings);
  const clientRule = rule.recipientRoles.some((role) => isClientRole(role));
  const kind = clientRule ? 'CLIENT' : 'STAFF';
  const range: DayRange | null =
    (clientRule ? supports.clientDays : supports.staffDays) ?? null;

  // A timing the subject does not offer (BEFORE_TIME keeps its own message below).
  if (rule.timing !== 'BEFORE_TIME' && !timings.includes(rule.timing)) {
    throw fieldError(
      'timing',
      payment && rule.timing === 'DAY_AT_TIME'
        ? MSG_USE_SPECIFIC_DAYS
        : MSG_TIMING_UNAVAILABLE,
    );
  }
  if (
    rule.timing === 'BEFORE_TIME' &&
    supports.hasOwnTime &&
    !timings.includes('BEFORE_TIME')
  ) {
    throw fieldError('timing', MSG_TIMING_UNAVAILABLE);
  }

  const assertDay = (
    field: 'offsetDays' | 'offsetDaysList',
    day: number,
  ): void => {
    if (range === null) return;
    if (day < range.min || day > range.max) {
      throw fieldError(field, dayMessage(kind, supports));
    }
  };

  switch (rule.timing) {
    case 'DAY_AT_TIME':
      if (sent.minutesBefore !== undefined) {
        throw fieldError('minutesBefore', MSG_NOT_USED);
      }
      if (sent.offsetDaysList !== undefined) {
        throw fieldError('offsetDaysList', MSG_NOT_USED);
      }
      if (rule.offsetDays === null) {
        throw fieldError('offsetDays', MSG_REQUIRED);
      }
      if (rule.sendTime === null) throw fieldError('sendTime', MSG_REQUIRED);
      if (
        supports.minOffsetDays !== undefined &&
        rule.offsetDays < supports.minOffsetDays
      ) {
        throw fieldError(
          'offsetDays',
          MSG_OFFSET_TOO_SMALL(supports.minOffsetDays),
        );
      }
      break;
    case 'BEFORE_TIME':
      if (sent.offsetDays !== undefined) {
        throw fieldError('offsetDays', MSG_NOT_USED);
      }
      if (sent.sendTime !== undefined) {
        throw fieldError('sendTime', MSG_NOT_USED);
      }
      if (sent.offsetDaysList !== undefined) {
        throw fieldError('offsetDaysList', MSG_NOT_USED);
      }
      if (rule.minutesBefore === null) {
        throw fieldError('minutesBefore', MSG_REQUIRED);
      }
      if (!supports.hasOwnTime) throw fieldError('timing', MSG_NO_OWN_TIME);
      if (rule.grouped) throw fieldError('grouped', MSG_NOT_GROUPED);
      break;
    case 'DAYS_AT_TIME': {
      if (sent.offsetDays !== undefined) {
        throw fieldError('offsetDays', MSG_NOT_USED);
      }
      if (sent.minutesBefore !== undefined) {
        throw fieldError('minutesBefore', MSG_NOT_USED);
      }
      if (rule.offsetDaysList.length === 0) {
        throw fieldError('offsetDaysList', MSG_REQUIRED);
      }
      if (rule.offsetDaysList.length > REMINDER_DAYS_LIST_MAX) {
        throw fieldError('offsetDaysList', MSG_DAYS_TOO_MANY);
      }
      if (new Set(rule.offsetDaysList).size !== rule.offsetDaysList.length) {
        throw fieldError('offsetDaysList', MSG_DAYS_DUPLICATE);
      }
      for (const day of rule.offsetDaysList) assertDay('offsetDaysList', day);
      if (rule.sendTime === null) throw fieldError('sendTime', MSG_REQUIRED);
      break;
    }
    case 'DAILY':
      if (sent.offsetDaysList !== undefined) {
        throw fieldError('offsetDaysList', MSG_NOT_USED);
      }
      if (sent.minutesBefore !== undefined) {
        throw fieldError('minutesBefore', MSG_NOT_USED);
      }
      if (rule.offsetDays === null) {
        throw fieldError('offsetDays', MSG_REQUIRED);
      }
      assertDay('offsetDays', rule.offsetDays);
      if (rule.sendTime === null) throw fieldError('sendTime', MSG_REQUIRED);
      break;
    default: {
      const unreachable: never = rule.timing;
      return unreachable;
    }
  }

  const staffRoles = rule.recipientRoles.filter((role) => !isClientRole(role));
  // A subject with only a client schedule has no staff reminders (plan 25, 4.2).
  if (
    supports.recipientRoles.length === 0 &&
    supports.clientRole !== undefined &&
    supports.clientRole !== null &&
    staffRoles.length > 0
  ) {
    throw fieldError('recipientRoles', MSG_DOCUMENTS_ELSEWHERE);
  }
  if (clientRule) {
    if (supports.clientDays === undefined || supports.clientDays === null) {
      throw fieldError(
        'recipientRoles',
        payment && supports.serviceFilter !== true
          ? MSG_CLIENT_ELSEWHERE
          : MSG_ROLE_UNSUPPORTED,
      );
    }
    // The client role of another subject ("Sends documents" on a payment reminder).
    const ownRole = supports.clientRole ?? 'CLIENT_BILLING_CONTACTS';
    if (
      rule.recipientRoles.some((role) => isClientRole(role) && role !== ownRole)
    ) {
      throw fieldError('recipientRoles', MSG_ROLE_UNSUPPORTED);
    }
    if (staffRoles.length > 0) {
      throw fieldError('recipientRoles', MSG_CLIENT_ONLY_ROLE);
    }
    if (rule.channels.length !== 1 || rule.channels[0] !== 'EMAIL') {
      throw fieldError('channels', MSG_CLIENT_EMAIL_ONLY);
    }
    if (!rule.grouped) throw fieldError('grouped', MSG_CLIENT_GROUPED);
    return;
  }
  if (staffRoles.some((role) => !supports.recipientRoles.includes(role))) {
    throw fieldError('recipientRoles', MSG_ROLE_UNSUPPORTED);
  }
  // "Every day" is only for the roles the subject allows it for (plan 25, Q7).
  if (
    rule.timing === 'DAILY' &&
    supports.dailyRoles !== undefined &&
    staffRoles.some((role) => !supports.dailyRoles?.includes(role))
  ) {
    throw fieldError('recipientRoles', MSG_DAILY_ROLES);
  }
  // "Only for these services" belongs to the service subjects.
  const only = rule.serviceIds ?? [];
  if (only.length > 0 && supports.serviceFilter !== true) {
    throw fieldError('serviceIds', MSG_NOT_USED);
  }
  if (
    only.length > REMINDER_SERVICE_FILTER_MAX ||
    new Set(only).size !== only.length
  ) {
    throw fieldError('serviceIds', MSG_SERVICE_UNKNOWN);
  }
}

/** True when the rule is the client's schedule (plan 23, 4.3). */
export function isClientSchedule(
  rule: Pick<RuleFields, 'recipientRoles'>,
): boolean {
  return rule.recipientRoles.some((role) => isClientRole(role));
}

/** The same set of values, in any order. */
export function sameSet<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((value) => b.includes(value));
}

/** Two rules that would send the same reminders: same moment, roles and channels. */
export function isSameReminder(
  a: Pick<
    RuleFields,
    | 'timing'
    | 'offsetDays'
    | 'sendTime'
    | 'minutesBefore'
    | 'offsetDaysList'
    | 'channels'
    | 'recipientRoles'
  > & { serviceIds?: readonly string[] | undefined },
  b: typeof a,
): boolean {
  return (
    a.timing === b.timing &&
    a.offsetDays === b.offsetDays &&
    a.sendTime === b.sendTime &&
    a.minutesBefore === b.minutesBefore &&
    sameSet(a.offsetDaysList, b.offsetDaysList) &&
    sameSet(a.channels, b.channels) &&
    sameSet(a.recipientRoles, b.recipientRoles) &&
    sameSet(a.serviceIds ?? [], b.serviceIds ?? [])
  );
}
