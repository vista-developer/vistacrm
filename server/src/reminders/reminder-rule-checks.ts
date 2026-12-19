/**
 * The field rules of a reminder rule (plan 17, section 4), pure so they can be
 * tested without a database. They run on the whole rule: on update, the
 * stored rule with the changes applied.
 */
import { fieldError } from '../common/errors/field-error';
import type {
  ReminderChannel,
  ReminderRecipientRole,
  ReminderTiming,
} from '../generated/prisma/client';

export const MSG_NOT_USED = 'Not used for this kind of reminder';
export const MSG_REQUIRED = 'This is required';
export const MSG_NO_OWN_TIME = 'This subject has no time of its own';
export const MSG_ROLE_UNSUPPORTED = "This reminder can't go to that person";
export const MSG_NOT_GROUPED = 'Only a reminder on a set day can be grouped';
export const MSG_SUBJECT_UNAVAILABLE = 'This kind of reminder is not available';
export const MSG_OFFSET_TOO_SMALL = (min: number): string =>
  `Choose ${min} day${min === 1 ? '' : 's'} or more after sending`;

export type RuleFields = {
  timing: ReminderTiming;
  offsetDays: number | null;
  sendTime: string | null;
  minutesBefore: number | null;
  channels: ReminderChannel[];
  recipientRoles: ReminderRecipientRole[];
  grouped: boolean;
  isActive: boolean;
};

/** Which fields a request carried: only the keys that were sent. */
export type SentFields = Partial<{
  timing: unknown;
  offsetDays: unknown;
  sendTime: unknown;
  minutesBefore: unknown;
  grouped: unknown;
}>;

const CHANNEL_ORDER: readonly ReminderChannel[] = ['IN_APP', 'EMAIL'];
const ROLE_ORDER: readonly ReminderRecipientRole[] = [
  'ASSIGNEE',
  'OWNER',
  'REPORTING_MANAGER',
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

/**
 * Throws a 400 on the first field that does not fit. `supports` is what the
 * subject's resolver offers.
 */
export function assertRuleFields(
  rule: RuleFields,
  sent: SentFields,
  supports: {
    hasOwnTime: boolean;
    recipientRoles: readonly ReminderRecipientRole[];
    /** The smallest `offsetDays` a day rule may have, when the subject sets one. */
    minOffsetDays?: number | undefined;
  },
): void {
  switch (rule.timing) {
    case 'DAY_AT_TIME':
      if (sent.minutesBefore !== undefined) {
        throw fieldError('minutesBefore', MSG_NOT_USED);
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
      if (rule.minutesBefore === null) {
        throw fieldError('minutesBefore', MSG_REQUIRED);
      }
      if (!supports.hasOwnTime) throw fieldError('timing', MSG_NO_OWN_TIME);
      if (rule.grouped) throw fieldError('grouped', MSG_NOT_GROUPED);
      break;
    default: {
      const unreachable: never = rule.timing;
      return unreachable;
    }
  }
  if (
    rule.recipientRoles.some((role) => !supports.recipientRoles.includes(role))
  ) {
    throw fieldError('recipientRoles', MSG_ROLE_UNSUPPORTED);
  }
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
    | 'channels'
    | 'recipientRoles'
  >,
  b: typeof a,
): boolean {
  return (
    a.timing === b.timing &&
    a.offsetDays === b.offsetDays &&
    a.sendTime === b.sendTime &&
    a.minutesBefore === b.minutesBefore &&
    sameSet(a.channels, b.channels) &&
    sameSet(a.recipientRoles, b.recipientRoles)
  );
}
