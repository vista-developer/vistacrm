import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Edit02Icon,
  Mail01Icon,
  RepeatIcon,
} from "@hugeicons/core-free-icons";
import { parseDay } from "@/lib/deals";
import type {
  BillingInterval,
  QuotationDetail,
  QuotationListItem,
  QuotationStatus,
} from "@/types";

type HugeIcon = typeof Clock01Icon;

export const QUOTATION_STATUSES: QuotationStatus[] = [
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "EXPIRED",
  "SUPERSEDED",
];

export const STATUS_LABEL: Record<QuotationStatus, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  EXPIRED: "Expired",
  SUPERSEDED: "Replaced",
};

/** Badge variant and icon per status. The label is always shown, so colour is never the only signal. */
export const STATUS_BADGE: Record<
  QuotationStatus,
  { variant: "default" | "secondary" | "outline" | "destructive"; icon: HugeIcon; muted?: boolean }
> = {
  DRAFT: { variant: "outline", icon: Edit02Icon },
  SENT: { variant: "secondary", icon: Mail01Icon },
  ACCEPTED: { variant: "default", icon: CheckmarkCircle02Icon },
  REJECTED: { variant: "destructive", icon: CancelCircleIcon },
  EXPIRED: { variant: "outline", icon: Clock01Icon },
  SUPERSEDED: { variant: "outline", icon: RepeatIcon, muted: true },
};

/** "QT-2026-0001 v2". */
export function versionLabel(number: string, version: number): string {
  return `${number} v${version}`;
}

/** The PDF's file name, as the server names it: "QT-2026-0001-v2.pdf". */
export function pdfFileName(number: string, version: number): string {
  return `${number}-v${version}.pdf`;
}

/** The server's rule for a quantity: up to 8 digits and 2 decimals. */
export const QUANTITY_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;

/** True when the text is a quantity above zero. A string test, not arithmetic. */
export function isPositiveQuantity(text: string): boolean {
  return QUANTITY_PATTERN.test(text) && /[1-9]/.test(text);
}

const PERIOD_WORDS: Record<BillingInterval, string | null> = {
  ONE_TIME: null,
  MONTHLY: "per month",
  QUARTERLY: "per quarter",
  YEARLY: "per year",
};

/** "per month", or null for one-time work. */
export function periodWords(interval: BillingInterval): string | null {
  return PERIOD_WORDS[interval];
}

/** Whole days from `today` to `day` (both "YYYY-MM-DD"). Dates, not money. */
export function daysBetween(today: string, day: string): number {
  const ms = parseDay(day).getTime() - parseDay(today).getTime();
  return Math.round(ms / 86_400_000);
}

/** "in 2 days", "today", "tomorrow", "3 days ago". */
export function relativeDays(today: string, day: string): string {
  const days = daysBetween(today, day);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/** The deal page a quotation belongs to, when the reader may open it. */
export function dealHref(item: Pick<QuotationListItem, "deal">): string | null {
  return item.deal.canOpen ? `/deals/${item.deal.id}` : null;
}

/** True while the page should poll for the end of a send. */
export function isSending(quotation: Pick<QuotationDetail, "sending">): boolean {
  return quotation.sending;
}

export const NO_DEAL_ACCESS = "A deal you can't open";
