import {
  Alert02Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Money03Icon,
} from "@hugeicons/core-free-icons";
import { shortDay } from "@/lib/engagements";
import type {
  BillingCycleStatus,
  BillingInterval,
  PaymentSource,
  PaymentView,
} from "@/types";

type HugeIcon = typeof Clock01Icon;

export const BILLING_CYCLE_STATUS_LABEL: Record<BillingCycleStatus, string> = {
  UNPAID: "Not paid",
  PARTIAL: "Partly paid",
  PAID: "Paid",
  WAIVED: "Waived",
};

/** Solid tones with white text, as the proforma states; the label and an icon always show. */
export const BILLING_CYCLE_STATUS_BADGE: Record<
  BillingCycleStatus,
  { variant?: "outline" | "secondary"; className?: string; icon: HugeIcon }
> = {
  UNPAID: { variant: "outline", icon: Clock01Icon },
  PARTIAL: {
    className: "bg-lead-contacted text-lead-foreground",
    icon: Money03Icon,
  },
  PAID: {
    className: "bg-stage-won text-stage-foreground",
    icon: CheckmarkCircle02Icon,
  },
  WAIVED: { variant: "secondary", icon: CancelCircleIcon },
};

export const OVERDUE_BADGE = {
  className: "bg-stage-lost text-stage-foreground",
  icon: Alert02Icon,
};

export const BILLING_STATUS_FILTERS: BillingCycleStatus[] = [
  "UNPAID",
  "PARTIAL",
  "PAID",
];

export type DueFilter =
  | "OVERDUE"
  | "LATE_1_30"
  | "LATE_31_60"
  | "LATE_61_90"
  | "LATE_OVER_90"
  | "NEXT_30_DAYS"
  | "LATER";
export const DUE_FILTERS: DueFilter[] = [
  "OVERDUE",
  "LATE_1_30",
  "LATE_31_60",
  "LATE_61_90",
  "LATE_OVER_90",
  "NEXT_30_DAYS",
  "LATER",
];
export const DUE_FILTER_LABEL: Record<DueFilter, string> = {
  OVERDUE: "Overdue",
  LATE_1_30: "1–30 days late",
  LATE_31_60: "31–60 days late",
  LATE_61_90: "61–90 days late",
  LATE_OVER_90: "Over 90 days late",
  NEXT_30_DAYS: "Next 30 days",
  LATER: "Later",
};

export type TaxInvoiceFilter = "WITH" | "WITHOUT";
export const TAX_INVOICE_FILTERS: TaxInvoiceFilter[] = ["WITH", "WITHOUT"];
export const TAX_INVOICE_FILTER_LABEL: Record<TaxInvoiceFilter, string> = {
  WITH: "With a tax invoice",
  WITHOUT: "Without a tax invoice",
};

/** "1 Jan 2027 to 31 Jan 2027", or "One-time". */
export function periodText(start: string, end: string | null): string {
  return end ? `${shortDay(start)} to ${shortDay(end)}` : "One-time";
}

export const INTERVAL_PERIOD_WORD: Record<BillingInterval, string> = {
  ONE_TIME: "One-time",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  YEARLY: "Yearly",
};

/** Where a payment came from, in plain words. */
export function paymentSourceText(payment: PaymentView): string {
  const source: PaymentSource = payment.source;
  if (source === "ONLINE") return "By card (Stripe)";
  if (source === "PROFORMA_MARK") {
    return payment.proforma
      ? `Marked paid on ${payment.proforma.number}`
      : "Marked paid on a proforma";
  }
  return payment.recordedBy ? `Recorded by ${payment.recordedBy.name}` : "Recorded";
}

export const WAITING_REASON_TEXT = {
  NOT_SET_UP:
    "The client is not set up yet. Set up the client from the deal and this payment lands on the first period.",
  DOES_NOT_FIT: "It does not fit a period. Choose one.",
} as const;

/** The first problem with a PDF before it is sent, or null. */
export function checkPdf(file: File): string | null {
  if (file.size === 0) return "This file is empty";
  if (file.size > 10 * 1024 * 1024) return "The file is larger than 10 MB";
  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  return isPdf ? null : "Choose a PDF";
}
