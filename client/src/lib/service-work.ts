import {
  addDays,
  addMonths,
  endOfMonth,
  format,
  isSameDay,
  startOfMonth,
} from "date-fns";
import {
  Alert02Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  CircleIcon,
  Clock01Icon,
  FileSearchIcon,
  Loading03Icon,
  PauseCircleIcon,
} from "@hugeicons/core-free-icons";
import { parseDay } from "@/components/common/DatePicker";
import { firstPeriodEnd, shortDay } from "@/lib/engagements";
import type {
  BillingInterval,
  ClientServiceStatus,
  ServiceBoardStatus,
  ServiceCycleStatus,
  ServiceDueFilter,
  ServiceOutcome,
} from "@/types";

type HugeIcon = typeof Clock01Icon;

export const SERVICE_CYCLE_STATUS_LABEL: Record<ServiceCycleStatus, string> = {
  NOT_STARTED: "Not started",
  WAITING_DOCUMENTS: "Waiting for documents",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  DONE: "Done",
  SKIPPED: "Skipped",
};

/** Board columns, left to right. Skipped work is in the list only. */
export const SERVICE_BOARD_STATUSES: ServiceBoardStatus[] = [
  "NOT_STARTED",
  "WAITING_DOCUMENTS",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
];

/** Every status, for the list's Status filter and the status select. */
export const SERVICE_CYCLE_STATUSES: ServiceCycleStatus[] = [
  ...SERVICE_BOARD_STATUSES,
  "SKIPPED",
];

export const SERVICE_BOARD_LIMITS = [25, 50, 100] as const;

/**
 * Solid tones with white text, reusing the lead and stage values the billing badge uses (no new
 * theme colours). The label and an icon always show, so colour is never the only signal.
 */
export const SERVICE_CYCLE_STATUS_BADGE: Record<
  ServiceCycleStatus,
  { variant?: "outline" | "secondary"; className?: string; icon: HugeIcon }
> = {
  NOT_STARTED: { variant: "outline", icon: CircleIcon },
  WAITING_DOCUMENTS: {
    className: "bg-lead-atc text-lead-foreground",
    icon: FileSearchIcon,
  },
  IN_PROGRESS: {
    className: "bg-stage-open text-stage-foreground",
    icon: Loading03Icon,
  },
  IN_REVIEW: {
    className: "bg-lead-contacted text-lead-foreground",
    icon: Clock01Icon,
  },
  DONE: {
    className: "bg-stage-won text-stage-foreground",
    icon: CheckmarkCircle02Icon,
  },
  SKIPPED: {
    className: "bg-lead-junk text-lead-foreground",
    icon: CancelCircleIcon,
  },
};

/** The small dot in a board column header. */
export const SERVICE_COLUMN_DOT: Record<ServiceBoardStatus, string> = {
  NOT_STARTED: "bg-muted-foreground/40",
  WAITING_DOCUMENTS: "bg-lead-atc",
  IN_PROGRESS: "bg-stage-open",
  IN_REVIEW: "bg-lead-contacted",
  DONE: "bg-stage-won",
};

export const OVERDUE_DUE_BADGE = {
  className: "bg-due-overdue text-due-foreground",
  icon: Alert02Icon,
};

export const SERVICE_DUE_FILTERS: ServiceDueFilter[] = [
  "OVERDUE",
  "NEXT_7_DAYS",
  "NEXT_30_DAYS",
  "LATER",
];
export const SERVICE_DUE_FILTER_LABEL: Record<ServiceDueFilter, string> = {
  OVERDUE: "Overdue",
  NEXT_7_DAYS: "Next 7 days",
  NEXT_30_DAYS: "Next 30 days",
  LATER: "Later",
};

export const CLIENT_SERVICE_STATUS_LABEL: Record<ClientServiceStatus, string> =
  {
    WAITING: "Starts with first payment",
    ACTIVE: "Active",
    PAUSED: "Paused",
    ENDED: "Ended",
  };

export const CLIENT_SERVICE_STATUS_BADGE: Record<
  ClientServiceStatus,
  { variant: "outline" | "secondary"; className?: string; icon: HugeIcon }
> = {
  WAITING: { variant: "outline", icon: Clock01Icon },
  ACTIVE: { variant: "secondary", icon: CheckmarkCircle02Icon },
  PAUSED: { variant: "secondary", icon: PauseCircleIcon },
  ENDED: {
    variant: "outline",
    className: "text-muted-foreground",
    icon: CancelCircleIcon,
  },
};

export const NOT_ASSIGNED = "Not assigned";
export const NO_CLIENT_ACCESS = "A client you can't see";

/** The word the server accepts in `assigneeIds` for "Not assigned". */
export const NO_ASSIGNEE_VALUE = "none";

const MONTH = "MMM";

/**
 * "Jan 2027", "Jan–Mar 2027", "2027", "Feb 2027–Jan 2028" or "One-time". A period that does not
 * start on the 1st or end on a month end is shown with its two dates.
 */
export function servicePeriodLabel(
  start: string,
  end: string | null,
): string {
  const from = parseDay(start);
  if (!end) return "One-time";
  const to = parseDay(end);
  if (!from || !to) return end ? `${start} to ${end}` : start;
  const wholeMonths =
    isSameDay(from, startOfMonth(from)) && isSameDay(to, endOfMonth(to));
  if (!wholeMonths) return `${shortDay(start)} to ${shortDay(end)}`;
  const sameYear = from.getFullYear() === to.getFullYear();
  const sameMonth = sameYear && from.getMonth() === to.getMonth();
  if (sameMonth) return format(from, `${MONTH} yyyy`);
  if (sameYear) {
    if (from.getMonth() === 0 && to.getMonth() === 11) {
      return String(from.getFullYear());
    }
    return `${format(from, MONTH)}–${format(to, `${MONTH} yyyy`)}`;
  }
  return `${format(from, `${MONTH} yyyy`)}–${format(to, `${MONTH} yyyy`)}`;
}

/**
 * The due date a rule gives, as the server works it out: `months` calendar months after the anchor
 * (clamped to a short month's last day), then `days`. Only a preview: the server decides.
 */
export function dueDateFor(
  anchor: string,
  months: number,
  days: number,
): string | null {
  const date = parseDay(anchor);
  if (!date) return null;
  return format(addDays(addMonths(date, months), days), "yyyy-MM-dd");
}

/** The first period's text and due date for the form's live preview, or null with no valid start. */
export function firstWorkPreview(
  startDate: string,
  frequency: BillingInterval,
  months: number,
  days: number,
): { period: string; due: string } | null {
  if (!parseDay(startDate)) return null;
  const end = firstPeriodEnd(startDate, frequency);
  const due = dueDateFor(end ?? startDate, months, days);
  return due ? { period: servicePeriodLabel(startDate, end), due } : null;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * "28 days after the period ends", "9 months after the period ends", "On the last day of the
 * period". One-time work counts from when it starts.
 */
export function dueRuleText(
  rule: { monthsAfter: number; daysAfter: number },
  frequency: BillingInterval = "MONTHLY",
): string {
  const anchor = frequency === "ONE_TIME" ? "it starts" : "the period ends";
  const parts: string[] = [];
  if (rule.monthsAfter > 0)
    parts.push(plural(rule.monthsAfter, "month", "months"));
  if (rule.daysAfter > 0) parts.push(plural(rule.daysAfter, "day", "days"));
  if (parts.length === 0) {
    return frequency === "ONE_TIME"
      ? "On the day it starts"
      : "On the last day of the period";
  }
  return `${parts.join(" and ")} after ${anchor}`;
}

/** "Due 28 days after the period ends", for the catalog list and form. */
export function catalogDueText(months: number, days: number): string {
  const text = dueRuleText({ monthsAfter: months, daysAfter: days });
  return text.startsWith("On ") ? text : `Due ${text}`;
}

/** Outcomes of work due in a period (the Services list's Outcome filter; Plan 26 B). */
export const SERVICE_OUTCOME_LABEL: Record<ServiceOutcome, string> = {
  ON_TIME: "Done on time",
  DONE_LATE: "Done late",
  SKIPPED: "Skipped",
  OPEN: "Open, not late",
  LATE_NOW: "Late now",
};
