import {
  Call02Icon,
  Mail01Icon,
  Task01Icon,
  UserGroupIcon,
  WhatsappIcon,
} from "@hugeicons/core-free-icons";
import { addDays, companyParts, formatClock, shortDay } from "@/lib/company-time";
import type {
  FollowUpItem,
  FollowUpOutcome,
  FollowUpType,
  ReassignEntity,
} from "@/types";

export const FOLLOW_UP_TYPES: FollowUpType[] = [
  "CALL",
  "WHATSAPP",
  "EMAIL",
  "MEETING",
  "OTHER",
];

export const FOLLOW_UP_TYPE_LABEL: Record<FollowUpType, string> = {
  CALL: "Call",
  WHATSAPP: "WhatsApp",
  EMAIL: "Email",
  MEETING: "Meeting",
  OTHER: "Other",
};

export const FOLLOW_UP_ICON = {
  CALL: Call02Icon,
  WHATSAPP: WhatsappIcon,
  EMAIL: Mail01Icon,
  MEETING: UserGroupIcon,
  OTHER: Task01Icon,
} satisfies Record<FollowUpType, typeof Call02Icon>;

export const FOLLOW_UP_OUTCOME_LABEL: Record<FollowUpOutcome, string> = {
  NO_ANSWER: "No answer",
  REACHED: "Reached them",
};

/** The words shown for a follow-up: its title, or its type ("Call") when it has none. */
export function followUpTitle(item: {
  type: FollowUpType;
  title: string | null;
}): string {
  return item.title?.trim() || FOLLOW_UP_TYPE_LABEL[item.type];
}

/** The follow-up's sentence for a screen reader and a dialog heading ("Finish call"). */
export function finishHeading(type: FollowUpType): string {
  return type === "OTHER"
    ? "Finish follow-up"
    : `Finish ${type === "WHATSAPP" ? "WhatsApp" : type.toLowerCase()}`;
}

/** The record's name in a sentence ("on the deal Acme"). */
export const FOLLOW_UP_RECORD_NOUN: Record<ReassignEntity, string> = {
  LEADS: "lead",
  ACCOUNTS: "company",
  CONTACTS: "contact",
  DEALS: "deal",
};

/** What a follow-up due date means today: closed ones are only labelled by how they ended. */
export type DueKind = "OVERDUE" | "TODAY" | "UPCOMING" | "DONE" | "CANCELLED";

export type DueText = {
  kind: DueKind;
  /** "Overdue · 16 Dec", "Today", "Tomorrow", "18 Dec, 2:30 PM". */
  text: string;
};

/** True when the stored time is the end of the company's day, which is how "all day" is saved. */
export function isAllDay(dueAt: string, timeZone: string): boolean {
  return companyParts(dueAt, timeZone).time === "23:59";
}

/**
 * The date badge's kind and wording, always in the company's time zone. `now` is only for
 * tests and for keeping one render consistent.
 */
export function describeDue(
  item: {
    dueAt: string;
    allDay?: boolean;
    status?: FollowUpItem["status"];
    closedAt?: string | null;
  },
  timeZone: string,
  today: string,
  now: number = Date.now(),
  /** The word for a late one; the dashboard says "Late". */
  lateWord = "Overdue",
): DueText {
  const shown =
    item.status === "DONE" || item.status === "CANCELLED"
      ? (item.closedAt ?? item.dueAt)
      : item.dueAt;
  const day = companyParts(shown, timeZone).date;
  if (item.status === "DONE") {
    return { kind: "DONE", text: `Done · ${shortDay(day, today)}` };
  }
  if (item.status === "CANCELLED") {
    return { kind: "CANCELLED", text: `Cancelled · ${shortDay(day, today)}` };
  }
  const allDay = item.allDay ?? isAllDay(item.dueAt, timeZone);
  const clock = allDay ? "" : formatClock(item.dueAt, timeZone);
  if (new Date(item.dueAt).getTime() < now) {
    return {
      kind: "OVERDUE",
      text: `${lateWord} · ${day === today && clock ? clock : shortDay(day, today)}`,
    };
  }
  if (day === today) {
    return { kind: "TODAY", text: clock ? `Today, ${clock}` : "Today" };
  }
  const label = day === addDays(today, 1) ? "Tomorrow" : shortDay(day, today);
  return { kind: "UPCOMING", text: clock ? `${label}, ${clock}` : label };
}

/** "Tomorrow", "Fri 18 Dec" or "Fri 18 Dec, 2:30 PM": the longer wording used in sentences. */
export function whenText(
  item: { dueAt: string; allDay?: boolean },
  timeZone: string,
  today: string,
): string {
  const day = companyParts(item.dueAt, timeZone).date;
  const allDay = item.allDay ?? isAllDay(item.dueAt, timeZone);
  const label =
    day === today
      ? "today"
      : day === addDays(today, 1)
        ? "tomorrow"
        : day === addDays(today, -1)
          ? "yesterday"
          : shortDay(day, today);
  return allDay ? label : `${label}, ${formatClock(item.dueAt, timeZone)}`;
}

/** Quick date choices in the add and finish dialogs, as days from today. */
export const QUICK_DAYS = [
  { label: "Tomorrow", days: 1 },
  { label: "In 3 days", days: 3 },
  { label: "In a week", days: 7 },
] as const;

/** The follow-up's own current date and time as the dialogs hold them. */
export function dueParts(
  item: Pick<FollowUpItem, "dueAt" | "allDay">,
  timeZone: string,
): { date: string; time: string } {
  const parts = companyParts(item.dueAt, timeZone);
  return { date: parts.date, time: item.allDay ? "" : parts.time };
}

/** The earliest open follow-up of a card's data, for the lead hint. */
export function firstOpen(items: FollowUpItem[]): FollowUpItem | undefined {
  return items
    .filter((item) => item.status === "OPEN")
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
}

const HINT_NOUN: Record<FollowUpType, string> = {
  CALL: "call",
  WHATSAPP: "WhatsApp message",
  EMAIL: "email",
  MEETING: "meeting",
  OTHER: "follow-up",
};

/** "Next: call tomorrow." or "Call was due yesterday." for the lead's header hint. */
export function followUpHint(
  item: Pick<FollowUpItem, "type" | "dueAt" | "allDay">,
  timeZone: string,
  today: string,
  now: number = Date.now(),
): string {
  const noun = HINT_NOUN[item.type];
  if (new Date(item.dueAt).getTime() >= now) {
    return `Next: ${noun} ${whenText(item, timeZone, today)}.`;
  }
  const day = companyParts(item.dueAt, timeZone).date;
  const allDay = item.allDay ?? isAllDay(item.dueAt, timeZone);
  const when =
    day === today
      ? allDay
        ? "today"
        : `at ${formatClock(item.dueAt, timeZone)}`
      : whenText({ dueAt: item.dueAt, allDay: true }, timeZone, today);
  return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} was due ${when}.`;
}

/** What a person fills in for one follow-up. `date` is "YYYY-MM-DD", `time` is "HH:mm" or "". */
export type FollowUpFieldValues = {
  type: FollowUpType;
  title: string;
  date: string;
  time: string;
};

export type FollowUpFieldKey = "title" | "date" | "time";
export type FollowUpFieldErrors = Partial<Record<FollowUpFieldKey, string>>;

/**
 * The checks the server repeats, so mistakes show before sending. `checkPast` is false when
 * editing a date and time that were not changed. One minute of lateness is allowed.
 */
export function checkFollowUpFields(
  values: FollowUpFieldValues,
  timeZone: string,
  { checkPast }: { checkPast: boolean },
): FollowUpFieldErrors {
  const errors: FollowUpFieldErrors = {};
  if (values.type === "OTHER" && !values.title.trim()) {
    errors.title = "Enter what needs doing";
  }
  if (!values.date) {
    errors.date = "Choose a date";
    return errors;
  }
  if (!checkPast) return errors;
  const now = companyParts(new Date(Date.now() - 60_000), timeZone);
  if (values.date < now.date) errors.date = "Choose today or a later date";
  else if (values.date === now.date && values.time && values.time < now.time) {
    errors.time = "Choose a time that hasn't passed";
  }
  return errors;
}

/** Puts the server's field errors (also for a nested `next`) under the right fields. */
export function placeFieldErrors(
  fieldErrors: Record<string, string[]> | undefined,
): FollowUpFieldErrors {
  const placed: FollowUpFieldErrors = {};
  for (const key of ["title", "date", "time"] as const) {
    const found = Object.entries(fieldErrors ?? {}).find(
      ([name]) => name === key || name.endsWith(`.${key}`),
    );
    if (found?.[1][0]) placed[key] = found[1][0];
  }
  return placed;
}
