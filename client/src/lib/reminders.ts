import type {
  CreateReminderRuleRequest,
  ReminderChannel,
  ReminderRecipientRole,
  ReminderRuleItem,
  ReminderSubject,
  ReminderSubjectFacts,
  ReminderTiming,
  UpdateReminderRuleRequest,
} from "@/types";

export const REMINDER_SUBJECTS: ReminderSubject[] = [
  "FOLLOW_UP_DUE",
  "QUOTATION_EXPIRY",
  "QUOTATION_NO_RESPONSE",
  "PAYMENT_DUE",
  "PAYMENT_OVERDUE",
  "SERVICE_DUE",
  "SERVICE_OVERDUE",
];

/** The kinds counted from a due date (payments, service work): they use the day picker. */
export function usesDayList(subject: ReminderSubject): boolean {
  return (
    subject === "PAYMENT_DUE" ||
    subject === "PAYMENT_OVERDUE" ||
    subject === "SERVICE_DUE" ||
    subject === "SERVICE_OVERDUE"
  );
}

/** The kinds about service work. */
export function isServiceSubject(subject: ReminderSubject): boolean {
  return subject === "SERVICE_DUE" || subject === "SERVICE_OVERDUE";
}

/**
 * The client-only kind: emails to a client's contacts after someone asks for documents. It has no
 * staff rules and is not in the staff list (`REMINDER_SUBJECTS`); it has the one documents schedule.
 */
export function isDocumentSubject(subject: ReminderSubject): boolean {
  return subject === "DOCUMENT_REQUEST";
}

/** The kinds counted in days from a date (the day picker): payments, service work and documents. */
export function usesDays(subject: ReminderSubject): boolean {
  return usesDayList(subject) || isDocumentSubject(subject);
}

export const REMINDER_SUBJECT_LABEL: Record<ReminderSubject, string> = {
  FOLLOW_UP_DUE: "Follow-ups",
  QUOTATION_EXPIRY: "Quotations about to expire",
  QUOTATION_NO_RESPONSE: "Quotations with no answer",
  PAYMENT_DUE: "Payments due",
  PAYMENT_OVERDUE: "Payments overdue",
  SERVICE_DUE: "Service work due",
  SERVICE_OVERDUE: "Service work overdue",
  DOCUMENT_REQUEST: "Asking clients for documents",
};

export const REMINDER_SUBJECT_HINT: Record<ReminderSubject, string> = {
  FOLLOW_UP_DUE:
    "Reminders about follow-ups that are still open. Done or cancelled ones are never reminded.",
  QUOTATION_EXPIRY: "Counted from the valid-until date",
  QUOTATION_NO_RESPONSE: "Counted from the day it was sent",
  PAYMENT_DUE: "Reminders for your team, counted from the due date.",
  PAYMENT_OVERDUE:
    "Reminders for your team after the due date. Stops as soon as the period is paid.",
  SERVICE_DUE: "Reminders for the person doing the work, counted from the work's due date.",
  SERVICE_OVERDUE:
    "After the due date, until the work is done or skipped. Add their manager and admins here to escalate.",
  DOCUMENT_REQUEST:
    "Emails to the client after someone asks for documents from a piece of work. Never more than 30 days after asking, never on days off, one email a day at most.",
};

/**
 * What differs between kinds of reminder, for the dialog. The server checks the same rules; these
 * only keep the dialog from offering a choice it would refuse. Follow-ups can have their own time
 * ("minutes before"); quotations are counted in days only, and no-answer reminders start one day
 * after sending.
 */
export const REMINDER_SUBJECT_FACTS: Record<
  ReminderSubject,
  {
    hasOwnTime: boolean;
    /** The smallest day offset (null: no limit). */
    minOffsetDays: number | null;
    /** The offset a new reminder starts with. */
    defaultOffsetDays: number;
    /** The role of the person the thing belongs to. */
    primaryRole: ReminderRecipientRole;
    /** Shown in the empty state: "Nobody is reminded about ...". */
    noun: string;
    /** Replaces the usual empty-state sentence. */
    emptyText?: string;
  }
> = {
  FOLLOW_UP_DUE: {
    hasOwnTime: true,
    minOffsetDays: null,
    defaultOffsetDays: 0,
    primaryRole: "ASSIGNEE",
    noun: "follow-ups",
  },
  QUOTATION_EXPIRY: {
    hasOwnTime: false,
    minOffsetDays: null,
    defaultOffsetDays: -2,
    primaryRole: "OWNER",
    noun: "quotations about to expire",
  },
  QUOTATION_NO_RESPONSE: {
    hasOwnTime: false,
    minOffsetDays: 1,
    defaultOffsetDays: 3,
    primaryRole: "OWNER",
    noun: "quotations with no answer",
  },
  PAYMENT_DUE: {
    hasOwnTime: false,
    minOffsetDays: null,
    defaultOffsetDays: 0,
    primaryRole: "OWNER",
    noun: "payments due",
    emptyText: "No reminders. Nobody on your team is reminded about payments due.",
  },
  PAYMENT_OVERDUE: {
    hasOwnTime: false,
    minOffsetDays: 1,
    defaultOffsetDays: 3,
    primaryRole: "OWNER",
    noun: "overdue payments",
    emptyText:
      "No reminders. Nobody on your team is reminded about overdue payments.",
  },
  SERVICE_DUE: {
    hasOwnTime: false,
    minOffsetDays: null,
    defaultOffsetDays: 0,
    primaryRole: "ASSIGNEE",
    noun: "service work due",
    emptyText: "No reminders. Nobody is reminded about service work due.",
  },
  SERVICE_OVERDUE: {
    hasOwnTime: false,
    minOffsetDays: 1,
    defaultOffsetDays: 1,
    primaryRole: "ASSIGNEE",
    noun: "overdue service work",
    emptyText: "No reminders. Nobody is reminded about overdue service work.",
  },
  DOCUMENT_REQUEST: {
    hasOwnTime: false,
    minOffsetDays: 1,
    defaultOffsetDays: 3,
    primaryRole: "ASSIGNEE",
    noun: "documents",
    emptyText: "Clients are not reminded about documents.",
  },
};

const PAYMENT_STAFF_ROLES: ReminderRecipientRole[] = [
  "OWNER",
  "REPORTING_MANAGER",
  "ADMINS",
];
const SERVICE_STAFF_ROLES: ReminderRecipientRole[] = [
  "ASSIGNEE",
  "REPORTING_MANAGER",
  "ADMINS",
];

/**
 * What the server says each kind accepts (`GET /reminder-rules/subjects`), used until it answers
 * or when it cannot. The server checks the same rules.
 */
export const FALLBACK_SUBJECT_FACTS: Record<ReminderSubject, ReminderSubjectFacts> = {
  FOLLOW_UP_DUE: {
    subject: "FOLLOW_UP_DUE",
    timings: ["DAY_AT_TIME", "BEFORE_TIME"],
    recipientRoles: ["ASSIGNEE", "REPORTING_MANAGER"],
    hasOwnTime: true,
    staffDays: { min: -30, max: 30 },
    clientDays: null,
    serviceFilter: false,
    dailyRoles: [],
    clientRole: null,
  },
  QUOTATION_EXPIRY: {
    subject: "QUOTATION_EXPIRY",
    timings: ["DAY_AT_TIME"],
    recipientRoles: ["OWNER", "REPORTING_MANAGER"],
    hasOwnTime: false,
    staffDays: { min: -30, max: 30 },
    clientDays: null,
    serviceFilter: false,
    dailyRoles: [],
    clientRole: null,
  },
  QUOTATION_NO_RESPONSE: {
    subject: "QUOTATION_NO_RESPONSE",
    timings: ["DAY_AT_TIME"],
    recipientRoles: ["OWNER", "REPORTING_MANAGER"],
    hasOwnTime: false,
    staffDays: { min: 1, max: 30 },
    clientDays: null,
    serviceFilter: false,
    dailyRoles: [],
    clientRole: null,
  },
  PAYMENT_DUE: {
    subject: "PAYMENT_DUE",
    timings: ["DAYS_AT_TIME", "DAILY"],
    recipientRoles: PAYMENT_STAFF_ROLES,
    hasOwnTime: false,
    staffDays: { min: -30, max: 0 },
    clientDays: { min: 0, max: 30 },
    serviceFilter: false,
    dailyRoles: PAYMENT_STAFF_ROLES,
    clientRole: "CLIENT_BILLING_CONTACTS",
  },
  PAYMENT_OVERDUE: {
    subject: "PAYMENT_OVERDUE",
    timings: ["DAYS_AT_TIME", "DAILY"],
    recipientRoles: PAYMENT_STAFF_ROLES,
    hasOwnTime: false,
    staffDays: { min: 1, max: 30 },
    clientDays: null,
    serviceFilter: false,
    dailyRoles: PAYMENT_STAFF_ROLES,
    clientRole: null,
  },
  SERVICE_DUE: {
    subject: "SERVICE_DUE",
    timings: ["DAYS_AT_TIME", "DAILY"],
    recipientRoles: SERVICE_STAFF_ROLES,
    hasOwnTime: false,
    staffDays: { min: -30, max: 0 },
    clientDays: null,
    serviceFilter: true,
    dailyRoles: ["ASSIGNEE", "REPORTING_MANAGER"],
    clientRole: null,
  },
  SERVICE_OVERDUE: {
    subject: "SERVICE_OVERDUE",
    timings: ["DAYS_AT_TIME", "DAILY"],
    recipientRoles: SERVICE_STAFF_ROLES,
    hasOwnTime: false,
    staffDays: { min: 1, max: 30 },
    clientDays: null,
    serviceFilter: true,
    dailyRoles: ["ASSIGNEE", "REPORTING_MANAGER"],
    clientRole: null,
  },
  DOCUMENT_REQUEST: {
    subject: "DOCUMENT_REQUEST",
    timings: ["DAYS_AT_TIME", "DAILY"],
    recipientRoles: [],
    hasOwnTime: false,
    staffDays: { min: 1, max: 30 },
    clientDays: { min: 1, max: 30 },
    serviceFilter: false,
    dailyRoles: [],
    clientRole: "CLIENT_DOCUMENT_CONTACTS",
  },
};

/** The server's facts for a kind, or the built-in ones. */
export function factsFor(
  subject: ReminderSubject,
  fromServer: readonly ReminderSubjectFacts[] | undefined,
): ReminderSubjectFacts {
  return (
    fromServer?.find((facts) => facts.subject === subject) ??
    FALLBACK_SUBJECT_FACTS[subject]
  );
}

export const REMINDER_TIMING_LABEL: Record<ReminderTiming, string> = {
  DAY_AT_TIME: "On a set day",
  BEFORE_TIME: "Before its time",
  DAYS_AT_TIME: "On specific days",
  DAILY: "Every day",
};

export const REMINDER_CHANNEL_LABEL: Record<ReminderChannel, string> = {
  IN_APP: "In the app",
  EMAIL: "By email",
};

export const REMINDER_ROLE_LABEL: Record<ReminderRecipientRole, string> = {
  ASSIGNEE: "The assigned person",
  OWNER: "The person the deal is assigned to",
  REPORTING_MANAGER: "Their manager",
  ADMINS: "Admins (everyone who sees all billing)",
  CLIENT_BILLING_CONTACTS: "The client's billing contacts",
  CLIENT_DOCUMENT_CONTACTS: "The client's contacts who send documents",
};

/** The role's words for a kind: service work says "the person doing the work". */
export function reminderRoleLabel(
  subject: ReminderSubject,
  role: ReminderRecipientRole,
): string {
  if (isServiceSubject(subject)) {
    if (role === "ASSIGNEE") return "The person doing the work";
    if (role === "ADMINS") return "Admins (everyone who sees all service work)";
  }
  return REMINDER_ROLE_LABEL[role];
}

/** Whether "Every day" may go to all of these roles on this kind. */
export function dailyAllowedFor(
  facts: Pick<ReminderSubjectFacts, "dailyRoles">,
  roles: readonly ReminderRecipientRole[],
): boolean {
  return roles.every((role) => facts.dailyRoles.includes(role));
}

/** Mirrors the server's `REMINDER_MINUTES_BEFORE`. */
export const MINUTES_BEFORE_VALUES = [5, 10, 15, 30, 60, 120] as const;
export const DEFAULT_MINUTES_BEFORE = 15;
export const DEFAULT_SEND_TIME = "08:30";
/** The time a new client reminder starts with. */
export const DEFAULT_CLIENT_SEND_TIME = "09:00";
/** The day offsets the dialog offers; a rule with another one shows it as an extra option. */
export const OFFSET_DAY_VALUES = [-3, -2, -1, 0, 1, 2, 3, 5, 7] as const;
/** At most this many days in one "On specific days" rule (the server's `REMINDER_DAYS_LIST_MAX`). */
export const REMINDER_DAYS_LIST_MAX = 10;
/** At most this many services in one rule's "Only for" list (the server's `REMINDER_SERVICE_FILTER_MAX`). */
export const REMINDER_SERVICE_FILTER_MAX = 20;

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** "8:30 AM" from "08:30". */
export function formatSendTime(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return time;
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

/** "15 minutes", "1 hour", "2 hours". */
export function formatMinutes(minutes: number): string {
  if (minutes % 60 === 0) return plural(minutes / 60, "hour");
  return plural(minutes, "minute");
}

export function describeOffset(offsetDays: number): string {
  if (offsetDays === 0) return "On the due day";
  return offsetDays < 0
    ? `${plural(-offsetDays, "day")} before`
    : `${plural(offsetDays, "day")} after`;
}

export const DAY_OPTIONS = OFFSET_DAY_VALUES.map((value) => ({
  value: String(value),
  label: describeOffset(value),
}));

export const MINUTE_OPTIONS = MINUTES_BEFORE_VALUES.map((value) => ({
  value: String(value),
  label: formatMinutes(value),
}));

/* ---- Payment reminders: days counted from the due date ---- */

const BEFORE_DAY_CHOICES = [-7, -3, -2, -1, 0];
const LATE_DAY_CHOICES = [0, 1, 2, 3, 5, 7, 10, 14, 21, 30];
const SERVICE_BEFORE_DAY_CHOICES = [-30, -14, -7, -3, -2, -1, 0];
/** Documents: days counted from the day the client was asked. */
const DOCUMENT_DAY_CHOICES = [1, 2, 3, 5, 7, 10, 14, 21, 30];

/** "3 days after asking". */
export function describeDocumentDay(day: number): string {
  return `${plural(day, "day")} after asking`;
}

/** "On the due day", "3 days late", "2 days before". */
export function describePaymentDay(day: number): string {
  if (day === 0) return "On the due day";
  return day > 0 ? `${plural(day, "day")} late` : `${plural(-day, "day")} before`;
}

/** The short form for a chip: "Due day", "3 days late", "2 days before". */
export function describePaymentDayShort(day: number): string {
  return day === 0 ? "Due day" : describePaymentDay(day);
}

/**
 * The days a payment rule offers inside the server's `range`. A day the rule already has that is
 * not in the usual list is added, so an old value is never hidden.
 */
export function paymentDayChoices(
  range: { min: number; max: number },
  stored: readonly number[] = [],
  subject?: ReminderSubject,
): number[] {
  const before =
    subject && isServiceSubject(subject)
      ? SERVICE_BEFORE_DAY_CHOICES
      : BEFORE_DAY_CHOICES;
  const usual =
    subject && isDocumentSubject(subject)
      ? DOCUMENT_DAY_CHOICES
      : range.max <= 0
        ? before
        : LATE_DAY_CHOICES;
  const all = new Set([
    ...usual.filter((day) => day >= range.min && day <= range.max),
    ...stored,
  ]);
  return [...all].sort((a, b) => a - b);
}

/** "3", "3 and 7", "1, 2 and 3". */
function joinNumbers(values: readonly number[]): string {
  if (values.length <= 1) return values.join("");
  return `${values.slice(0, -1).join(", ")} and ${values[values.length - 1]}`;
}

/** "3 and 7 days late", "1 day late", "2 days before". */
function dayGroup(values: readonly number[], late: boolean): string {
  const unit = values.length === 1 && Math.abs(values[0]) === 1 ? "day" : "days";
  const shown = late ? values : values.map((v) => -v);
  return `${joinNumbers(shown)} ${unit} ${late ? "late" : "before"}`;
}

/** "On the due day, and 3 and 7 days late", "3 days late", "2 days before". */
export function describeDays(days: readonly number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const before = sorted.filter((d) => d < 0).reverse();
  const late = sorted.filter((d) => d > 0);
  const groups = [
    ...(before.length > 0 ? [dayGroup(before, false)] : []),
    ...(late.length > 0 ? [dayGroup(late, true)] : []),
  ];
  const text = groups.join(" and ");
  if (!sorted.includes(0)) return text;
  return text ? `On the due day, and ${text}` : "On the due day";
}

/** Service work: "7 and 3 days before, and on the due day", "3 and 7 days late". */
function describeServiceDays(days: readonly number[]): string {
  const before = days.filter((d) => d < 0).sort((a, b) => a - b);
  const late = days.filter((d) => d > 0).sort((a, b) => a - b);
  const parts = [
    ...(before.length > 0 ? [dayGroup(before, false)] : []),
    ...(late.length > 0 ? [dayGroup(late, true)] : []),
  ];
  const text = parts.join(" and ");
  if (!days.includes(0)) return text;
  return text ? `${text}, and on the due day` : "On the due day";
}

/* ---- The "when" of a payment rule, as the dialogs hold it ---- */

export type PaymentWhen = {
  timing: "DAYS_AT_TIME" | "DAILY";
  /** The days of "On specific days". */
  days: number[];
  /** The first day of "Every day". */
  start: number;
  /** "HH:mm". */
  time: string;
};

const sortedDays = (days: readonly number[]) => [...days].sort((a, b) => a - b);

function sameDays(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((day) => b.includes(day));
}

export function whenFromRule(
  rule: Pick<ReminderRuleItem, "timing" | "offsetDays" | "offsetDaysList" | "sendTime">,
  fallbackTime: string,
): PaymentWhen {
  const daily = rule.timing === "DAILY";
  const start = rule.offsetDays ?? rule.offsetDaysList[0] ?? 0;
  return {
    timing: daily ? "DAILY" : "DAYS_AT_TIME",
    days: daily ? [start] : sortedDays(rule.offsetDaysList),
    start,
    time: rule.sendTime ?? fallbackTime,
  };
}

/** The timing fields as the API wants them: a list for specific days, one start day for every day. */
export function whenFields(
  when: PaymentWhen,
): Pick<
  CreateReminderRuleRequest,
  "timing" | "offsetDays" | "offsetDaysList" | "sendTime"
> {
  return when.timing === "DAYS_AT_TIME"
    ? {
        timing: "DAYS_AT_TIME",
        offsetDaysList: sortedDays(when.days),
        sendTime: when.time,
      }
    : { timing: "DAILY", offsetDays: when.start, sendTime: when.time };
}

/** Only what differs from `rule`; a changed timing sends all the fields of the new one. */
export function whenChanges(
  rule: ReminderRuleItem,
  when: PaymentWhen,
): Omit<UpdateReminderRuleRequest, "id" | "version"> {
  const fields = whenFields(when);
  if (when.timing !== rule.timing) return fields;
  const changes: Omit<UpdateReminderRuleRequest, "id" | "version"> = {};
  if (
    when.timing === "DAYS_AT_TIME" &&
    !sameDays(fields.offsetDaysList ?? [], rule.offsetDaysList)
  ) {
    changes.offsetDaysList = fields.offsetDaysList;
  }
  if (when.timing === "DAILY" && fields.offsetDays !== rule.offsetDays) {
    changes.offsetDays = fields.offsetDays;
  }
  if (fields.sendTime !== rule.sendTime) changes.sendTime = fields.sendTime;
  return changes;
}

/**
 * "On the day at 8:30 AM", "1 day after, at 8:30 AM", "15 minutes before its time",
 * "On the due day, and 3 and 7 days late, at 9:00 AM",
 * "Every working day from 3 days late until paid, at 9:00 AM".
 */
export function describeRule(
  rule: Pick<
    ReminderRuleItem,
    | "subject"
    | "timing"
    | "offsetDays"
    | "offsetDaysList"
    | "sendTime"
    | "minutesBefore"
    | "isClientSchedule"
  >,
): string {
  if (rule.timing === "BEFORE_TIME") {
    return `${formatMinutes(rule.minutesBefore ?? 0)} before its time`;
  }
  const time = rule.sendTime ? formatSendTime(rule.sendTime) : "";
  if (isDocumentSubject(rule.subject)) {
    if (rule.timing === "DAILY") {
      return `Every working day from ${describeDocumentDay(rule.offsetDays ?? 1)}, until the work moves on, at ${time}`;
    }
    const days = [...rule.offsetDaysList].sort((a, b) => a - b);
    return `${joinNumbers(days)} ${days.length === 1 && days[0] === 1 ? "day" : "days"} after asking, at ${time}`;
  }
  if (rule.timing === "DAYS_AT_TIME") {
    const days = isServiceSubject(rule.subject)
      ? describeServiceDays(rule.offsetDaysList)
      : describeDays(rule.offsetDaysList);
    return `${days}, at ${time}`;
  }
  const offset = rule.offsetDays ?? 0;
  if (rule.timing === "DAILY") {
    const from = offset === 0 ? "the due day" : describePaymentDay(offset);
    const to = isServiceSubject(rule.subject)
      ? rule.subject === "SERVICE_DUE"
        ? "up to the due day"
        : "until it is done or skipped"
      : rule.subject === "PAYMENT_DUE" && !rule.isClientSchedule
        ? "up to the due day"
        : "until paid";
    return `Every working day from ${from} ${to}, at ${time}`;
  }
  if (offset === 0) return `On the day at ${time}`;
  return `${describeOffset(offset)}, at ${time}`;
}

const AUDIENCE_NAME: Partial<Record<ReminderRecipientRole, string>> = {
  ASSIGNEE: "the assigned person",
  OWNER: "the deal owner",
  REPORTING_MANAGER: "their manager",
  ADMINS: "admins",
};

/** " · only for VAT return filing, Corporate tax return", or " · only for 2 services". */
function describeServiceFilter(
  serviceIds: readonly string[],
  serviceNames: ReadonlyMap<string, string> | undefined,
): string {
  if (serviceIds.length === 0) return "";
  const names = serviceIds.map((id) => serviceNames?.get(id));
  if (serviceNames && names.every((name): name is string => Boolean(name))) {
    return `only for ${names.join(", ")}`;
  }
  return `only for ${plural(serviceIds.length, "service")}`;
}

/**
 * "In the app and by email · to the assigned person · one message per person". Service reminders
 * add " · only for ..." when limited to some services; `serviceNames` (catalog names by id) is
 * optional and only readers of the catalog have it.
 */
export function describeAudience(
  rule: Pick<
    ReminderRuleItem,
    "subject" | "channels" | "recipientRoles" | "grouped" | "isClientSchedule" | "serviceIds"
  >,
  serviceNames?: ReadonlyMap<string, string>,
): string {
  if (rule.isClientSchedule) {
    return "By email · to the client · one email a day at most";
  }
  const app = rule.channels.includes("IN_APP");
  const email = rule.channels.includes("EMAIL");
  const how =
    app && email ? "In the app and by email" : email ? "By email" : "In the app";
  const service = isServiceSubject(rule.subject);
  const names = (["ASSIGNEE", "OWNER", "REPORTING_MANAGER", "ADMINS"] as const)
    .filter((role) => rule.recipientRoles.includes(role))
    .map((role) =>
      service && role === "ASSIGNEE"
        ? "the person doing the work"
        : (AUDIENCE_NAME[role] as string),
    );
  const who =
    names.length <= 1
      ? names.join("")
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return [
    how,
    who ? `to ${who}` : null,
    rule.grouped ? "one message per person" : null,
    service ? describeServiceFilter(rule.serviceIds, serviceNames) || null : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
