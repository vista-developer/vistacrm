import type {
  NotificationKind,
  ReminderChannel,
  ReminderRecipientRole,
  ReminderSkipReason,
  ReminderSubject,
  ReminderTiming,
} from '../generated/prisma/client';
import type { Recipient } from '../users/users.types';

export type { Recipient };

/** A rule as planning and checking need it (plan 17, 5.3). */
export type RuleSpec = {
  id: string;
  version: number;
  timing: ReminderTiming;
  offsetDays: number | null;
  sendTime: string | null;
  minutesBefore: number | null;
  channels: ReminderChannel[];
  recipientRoles: ReminderRecipientRole[];
  grouped: boolean;
  isActive: boolean;
};

/** What planning needs to know about one subject. */
export type PlanFacts = {
  companyId: string;
  timeZone: string;
  dueAt: Date;
  /** FOLLOW_UP_DUE: not all day. */
  hasTime: boolean;
  recipients: Partial<Record<ReminderRecipientRole, string>>;
};

/** The event as the send-time check sees it. */
export type EventRef = {
  id: string;
  companyId: string;
  subject: ReminderSubject;
  subjectId: string;
  rule: RuleSpec;
  recipientId: string;
  channel: ReminderChannel;
  fireAt: Date;
};

/**
 * One item that passed the check, already worded for its recipient: it only
 * names what the recipient may see at that moment (plan 17, 5.5).
 */
export type CheckedItem = {
  eventId: string;
  role: ReminderRecipientRole;
  timing: ReminderTiming;
  offsetDays: number | null;
  /** The rule sends one message for everything that fires together. */
  grouped: boolean;
  /** For ordering: the subject's own time. */
  sortKey: number;
  /** The kind of subject in words, such as "Call". */
  label: string;
  /** "2:30 PM" in company time, or null. */
  time: string | null;
  /** The item on one line, as the recipient may see it. */
  line: string;
  /** Who the subject belongs to, for a manager's message. */
  assignee: { id: string; name: string };
  /** An app path to the subject when the recipient may open it, or null. */
  link: string | null;
};

export type CheckResult =
  { ok: true; item: CheckedItem } | { ok: false; reason: ReminderSkipReason };

export type ReminderMessage = {
  title: string;
  lines: string[];
  link: string;
  /** Items left out of `lines`. */
  more: number;
};

export type ChangedSubject = { id: string; changedAt: Date };

/** One resolver per subject; it owns every read of the subject's tables. */
export interface ReminderResolver {
  readonly subject: ReminderSubject;
  readonly recipientRoles: readonly ReminderRecipientRole[];
  readonly hasOwnTime: boolean;
  /** The smallest `offsetDays` a rule may have (no-response: 1 day after sending). */
  readonly minOffsetDays?: number;
  /** Ids changed at or after `since`, ordered by id, for the change feed. */
  changedSince(
    since: Date,
    after: string | null,
    limit: number,
  ): Promise<ChangedSubject[]>;
  /** Ids that may need reminders now, for a full replan, ordered by id. */
  openIds(
    companyId: string,
    after: string | null,
    limit: number,
  ): Promise<string[]>;
  /** What planning needs, or null when nothing should be reminded. */
  planFacts(id: string): Promise<PlanFacts | null>;
  /** Send-time check for one recipient; never throws for an expected "no". */
  check(event: EventRef, recipient: Recipient, now: Date): Promise<CheckResult>;
  /** One message for one or more checked items of the same recipient and channel. */
  render(
    items: CheckedItem[],
    recipient: Recipient,
    channel: ReminderChannel,
  ): ReminderMessage;
}

export type ChannelContext = {
  /** Unique per person: a retry never makes a second message. */
  dedupeKey: string;
  kind: NotificationKind;
};

/** A way to reach a person. Throws when the message could not be sent. */
export interface NotificationChannel {
  readonly channel: ReminderChannel;
  send(
    message: ReminderMessage,
    recipient: Recipient,
    context: ChannelContext,
  ): Promise<void>;
}

export const NOTIFICATION_CHANNELS = Symbol('NOTIFICATION_CHANNELS');
