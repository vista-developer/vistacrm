import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Edit02Icon,
  Mail01Icon,
  Alert02Icon,
} from "@hugeicons/core-free-icons";
import { formatDay } from "@/lib/deals";
import type {
  BillingInterval,
  PaymentMethod,
  ProformaListItem,
  ProformaState,
} from "@/types";

type HugeIcon = typeof Clock01Icon;

export const PROFORMA_STATES: ProformaState[] = [
  "DRAFT",
  "DUE",
  "OVERDUE",
  "PROCESSING",
  "PAID",
  "CANCELLED",
];

export const PROFORMA_STATE_LABEL: Record<ProformaState, string> = {
  DRAFT: "Draft",
  DUE: "Due",
  OVERDUE: "Overdue",
  PROCESSING: "Payment processing",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

/**
 * Badge per state. Draft and Cancelled use the muted Badge variants; the others are solid with white
 * text (the same tokens as the lead and stage badges). The label and an icon always show, so colour is
 * never the only signal.
 */
export const PROFORMA_STATE_BADGE: Record<
  ProformaState,
  { variant?: "outline" | "secondary"; className?: string; icon: HugeIcon }
> = {
  DRAFT: { variant: "outline", icon: Edit02Icon },
  DUE: { className: "bg-lead-atc text-lead-foreground", icon: Mail01Icon },
  OVERDUE: { className: "bg-stage-lost text-stage-foreground", icon: Alert02Icon },
  PROCESSING: {
    className: "bg-lead-contacted text-lead-foreground",
    icon: Clock01Icon,
  },
  PAID: {
    className: "bg-stage-won text-stage-foreground",
    icon: CheckmarkCircle02Icon,
  },
  CANCELLED: { variant: "secondary", icon: CancelCircleIcon },
};

export const PAYMENT_METHODS: PaymentMethod[] = [
  "BANK_TRANSFER",
  "CARD",
  "CASH",
  "CHEQUE",
  "OTHER",
];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  CASH: "Cash",
  CHEQUE: "Cheque",
  OTHER: "Other",
};

const FIRST_WORDS: Record<BillingInterval, string> = {
  ONE_TIME: "First payment",
  MONTHLY: "First month",
  QUARTERLY: "First quarter",
  YEARLY: "First year",
};

/**
 * What the proforma asks for: "First month" (quarter, year), "First payment" for one-time work, or
 * the dates of a later period ("1 Jan 2027 to 31 Jan 2027").
 */
export function proformaFor(
  proforma: Pick<
    ProformaListItem,
    "purpose" | "periodStart" | "periodEnd" | "billingInterval"
  >,
): string {
  if (proforma.purpose === "FIRST_PAYMENT" || !proforma.periodStart) {
    return FIRST_WORDS[proforma.billingInterval];
  }
  return proforma.periodEnd
    ? `${formatDay(proforma.periodStart)} to ${formatDay(proforma.periodEnd)}`
    : `From ${formatDay(proforma.periodStart)}`;
}

/** The interval word of a later month, quarter or year, for the create dialog. */
export function laterWords(interval: BillingInterval): string {
  return interval === "QUARTERLY"
    ? "A later quarter"
    : interval === "YEARLY"
      ? "A later year"
      : "A later month";
}

export function firstWords(interval: BillingInterval): string {
  return interval === "ONE_TIME" ? "First payment" : FIRST_WORDS[interval];
}

/** The PDF's file name: "PI-2026-0001.pdf". */
export function proformaPdfFileName(number: string): string {
  return `${number}.pdf`;
}
