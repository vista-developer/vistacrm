import type {
  ReminderChannel,
  ReminderRecipientRole,
  ReminderRuleItem,
  ReminderSubject,
  ReminderTiming,
} from "@/types";

export const REMINDER_SUBJECTS: ReminderSubject[] = [
  "FOLLOW_UP_DUE",
  "QUOTATION_EXPIRY",
  "QUOTATION_NO_RESPONSE",
];

export const REMINDER_SUBJECT_LABEL: Record<ReminderSubject, string> = {
  FOLLOW_UP_DUE: "Follow-ups",
  QUOTATION_EXPIRY: "Quotations about to expire",
  QUOTATION_NO_RESPONSE: "Quotations with no answer",
};

export const REMINDER_SUBJECT_HINT: Record<ReminderSubject, string> = {
  FOLLOW_UP_DUE:
    "Reminders about follow-ups that are still open. Done or cancelled ones are never reminded.",
  QUOTATION_EXPIRY: "Counted from the valid-until date",
  QUOTATION_NO_RESPONSE: "Counted from the day it was sent",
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
};

export const REMINDER_TIMING_LABEL: Record<ReminderTiming, string> = {
  DAY_AT_TIME: "On a set day",
  BEFORE_TIME: "Before its time",
};

export const REMINDER_CHANNEL_LABEL: Record<ReminderChannel, string> = {
  IN_APP: "In the app",
  EMAIL: "By email",
};

export const REMINDER_ROLE_LABEL: Record<ReminderRecipientRole, string> = {
  ASSIGNEE: "The assigned person",
  OWNER: "The person the deal is assigned to",
  REPORTING_MANAGER: "Their manager",
};

/** Mirrors the server's `REMINDER_MINUTES_BEFORE`. */
export const MINUTES_BEFORE_VALUES = [5, 10, 15, 30, 60, 120] as const;
export const DEFAULT_MINUTES_BEFORE = 15;
export const DEFAULT_SEND_TIME = "08:30";
/** The day offsets the dialog offers; a rule with another one shows it as an extra option. */
export const OFFSET_DAY_VALUES = [-3, -2, -1, 0, 1, 2, 3, 5, 7] as const;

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

/** "On the day at 8:30 AM", "1 day after, at 8:30 AM", "15 minutes before its time". */
export function describeRule(
  rule: Pick<ReminderRuleItem, "timing" | "offsetDays" | "sendTime" | "minutesBefore">,
): string {
  if (rule.timing === "BEFORE_TIME") {
    return `${formatMinutes(rule.minutesBefore ?? 0)} before its time`;
  }
  const time = rule.sendTime ? formatSendTime(rule.sendTime) : "";
  const offset = rule.offsetDays ?? 0;
  if (offset === 0) return `On the day at ${time}`;
  return `${describeOffset(offset)}, at ${time}`;
}

/** "In the app and by email · to the assigned person · one message per person". */
export function describeAudience(
  rule: Pick<ReminderRuleItem, "channels" | "recipientRoles" | "grouped">,
): string {
  const app = rule.channels.includes("IN_APP");
  const email = rule.channels.includes("EMAIL");
  const how =
    app && email ? "In the app and by email" : email ? "By email" : "In the app";
  const owner = rule.recipientRoles.includes("OWNER");
  const person = owner || rule.recipientRoles.includes("ASSIGNEE");
  const manager = rule.recipientRoles.includes("REPORTING_MANAGER");
  const who = owner ? "the deal owner" : "the assigned person";
  const to =
    person && manager
      ? `to ${who} and their manager`
      : manager
        ? "to their manager"
        : `to ${who}`;
  return [how, to, rule.grouped ? "one message per person" : null]
    .filter(Boolean)
    .join(" · ");
}
