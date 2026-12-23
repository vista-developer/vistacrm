import type {
  NotificationKind,
  Prisma,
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
  /** DAYS_AT_TIME: the days, sorted. Empty for the other timings. */
  offsetDaysList: number[];
  channels: ReminderChannel[];
  recipientRoles: ReminderRecipientRole[];
  grouped: boolean;
  isActive: boolean;
  /** Service subjects: the catalog services the rule is for. Empty or absent = every service (plan 25). */
  serviceIds?: readonly string[];
};

/** Who a rule is for: staff (a user) or the client's contacts (plan 23, 5.9). */
export type RoleKind = 'STAFF' | 'CLIENT';

/** The first and last day (relative to the due date) a rule of one kind may use. */
export type DayRange = { min: number; max: number };

/** What planning needs to know about one subject. */
export type PlanFacts = {
  companyId: string;
  timeZone: string;
  dueAt: Date;
  /** FOLLOW_UP_DUE: not all day. */
  hasTime: boolean;
  /** Service subjects: the catalog service of the work, for a rule's "Only for" filter (plan 25). */
  serviceId?: string;
  /**
   * Who each role resolves to: user ids, except for the client roles, which
   * give contact ids (plan 23, 5.2).
   */
  recipients: Partial<Record<ReminderRecipientRole, readonly string[]>>;
};

/** The event as the send-time check sees it. */
export type EventRef = {
  id: string;
  companyId: string;
  subject: ReminderSubject;
  subjectId: string;
  rule: RuleSpec;
  /** Null for an event to a client contact. */
  recipientId: string | null;
  /** The client contact, for client events. */
  contactId?: string | null;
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
  /** Payment subjects: where the due date is against today (plan 23, 5.6). */
  phase?: 'BEFORE' | 'TODAY' | 'OVERDUE';
  /** Service subjects: whole days before (phase BEFORE) or after (phase OVERDUE) the due day (plan 25, 5.6). */
  days?: number;
  /** Service subjects: the title this item has when it is the only one in its message. */
  title?: string;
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

/** A client contact as a reminder recipient (plan 23, 5.1). No user scope: the system acts. */
export type ContactRecipient = {
  id: string;
  companyId: string;
  accountId: string | null;
  name: string;
  email: string | null;
  isBillingContact: boolean;
  /** Asked for documents for service work (plan 25). */
  isDocumentsContact: boolean;
  isPrimary: boolean;
  archived: boolean;
};

/** One period in a payment email (plan 23, 5.6). Money is already formatted. */
export type PaymentClientBlock = {
  /** The kind comes from the due date and today (the client is never written to before the due day). */
  kind: 'DUE' | 'OVERDUE';
  proformaNumber: string;
  period: string;
  /** "12 Jan 2027". */
  dueDate: string;
  /** What is still to pay, with the currency. */
  amount: string;
  /** Set when the period is part paid: the total with the currency. */
  total: string | null;
  link: string;
  /** The link takes a card payment: "View and pay", else "View proforma". */
  canPay: boolean;
  bank: {
    accountName: string;
    bankName: string;
    iban: string;
    swift: string | null;
  } | null;
};

/**
 * One piece of work in a document reminder email (plan 25, 5.14). Already in
 * words; never the work's own due date.
 */
export type DocumentRequestBlock = {
  service: string;
  /** "Jan-Mar 2027", or "One-time". */
  period: string;
  /** What the staff member asked for, as written. */
  message: string;
  /** "20 Feb 2027" when the staff member set a date. */
  sendBy: string | null;
  /** "3 Feb 2027". */
  askedOn: string;
};

/** What one client email says. The template turns it into a subject, text and HTML. */
export type PaymentClientMessage = {
  template: 'PAYMENT_REMINDER';
  company: string;
  replyTo: string | null;
  blocks: PaymentClientBlock[];
};

export type DocumentClientMessage = {
  template: 'DOCUMENT_REQUEST';
  company: string;
  replyTo: string | null;
  blocks: DocumentRequestBlock[];
};

export type ClientReminderMessage =
  PaymentClientMessage | DocumentClientMessage;

type ClientItemBase = {
  eventId: string;
  sortKey: number;
  /** The deal owner or the person doing the work, when active, for reply-to. */
  owner: { id: string; email: string } | null;
  company: string;
  /** The company profile email, for reply-to when the owners differ. */
  companyEmail: string | null;
};

/** One checked client item, worded at send time (plan 23, 5.6; plan 25, 5.9). */
export type PaymentCheckedItem = ClientItemBase & {
  template: 'PAYMENT_REMINDER';
  block: PaymentClientBlock;
};

export type DocumentCheckedItem = ClientItemBase & {
  template: 'DOCUMENT_REQUEST';
  block: DocumentRequestBlock;
};

export type ClientCheckedItem = PaymentCheckedItem | DocumentCheckedItem;

export type ClientCheckResult =
  | { ok: true; item: ClientCheckedItem }
  | { ok: false; reason: ReminderSkipReason };

/** What the rule dialogs may offer for one subject (plan 23, 4.3). */
export type ReminderSubjectFacts = {
  subject: ReminderSubject;
  timings: ReminderTiming[];
  recipientRoles: ReminderRecipientRole[];
  hasOwnTime: boolean;
  staffDays: DayRange;
  clientDays: DayRange | null;
  /** Rules of this subject may be limited to some services (plan 25). */
  serviceFilter: boolean;
  /** The roles a rule may send to with "Every day". */
  dailyRoles: ReminderRecipientRole[];
  /** The one client role of the subject, or null when it has no client schedule. */
  clientRole: ReminderRecipientRole | null;
};

/** One resolver per subject; it owns every read of the subject's tables. */
export interface ReminderResolver {
  readonly subject: ReminderSubject;
  /** Staff roles, in display order. */
  readonly recipientRoles: readonly ReminderRecipientRole[];
  readonly hasOwnTime: boolean;
  /** The smallest `offsetDays` a rule may have (no-response: 1 day after sending). */
  readonly minOffsetDays?: number;
  /** The timings the subject takes. Default: DAY_AT_TIME, and BEFORE_TIME with its own time. */
  readonly timings?: readonly ReminderTiming[];
  /**
   * One message for everything of the family that fires together; the engine
   * groups by this instead of the subject (plan 23, 5.9).
   */
  readonly groupFamily?: string;
  /** The subject's rules can be limited to some services (plan 25, 5.9). */
  readonly serviceFilter?: boolean;
  /** The one client role of the subject, when it has a client schedule (plan 25, 5.9). */
  readonly clientRole?: ReminderRecipientRole;
  /** The roles allowed with "Every day". Default: all of `recipientRoles`. */
  readonly dailyRoles?: readonly ReminderRecipientRole[];
  /**
   * Called inside the send-start transaction: false when the subject closed
   * meanwhile (the event is then stale). Optional; payments do not need it.
   */
  stillOpen?(
    tx: Prisma.TransactionClient,
    subjectId: string,
    companyId: string,
  ): Promise<boolean>;
  /** The words for a day outside the range, per kind. Default: the payment words. */
  dayMessage?(kind: RoleKind): string;
  /** Which of these catalog service ids exist for the company (a rule's "Only for" check). */
  knownServiceIds?(
    companyId: string,
    ids: readonly string[],
  ): Promise<string[]>;
  /** The days a rule may use, per kind. Absent: `minOffsetDays` to 30 for staff, no client rules. */
  dayRange?(kind: RoleKind): DayRange | null;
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
  /** Send-time check for a client contact (`contact` null: it is gone). Only subjects with client roles. */
  checkContact?(
    event: EventRef,
    contact: ContactRecipient | null,
    now: Date,
  ): Promise<ClientCheckResult>;
  /** One email for the checked items of one contact. */
  renderForContact?(
    items: ClientCheckedItem[],
    contact: ContactRecipient,
  ): ClientReminderMessage;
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

/** A way to reach a client contact (email only). Throws when it could not be sent. */
export interface ClientChannel {
  send(
    message: ClientReminderMessage,
    contact: ContactRecipient,
  ): Promise<void>;
}

export const NOTIFICATION_CHANNELS = Symbol('NOTIFICATION_CHANNELS');
export const CLIENT_CHANNEL = Symbol('CLIENT_CHANNEL');
