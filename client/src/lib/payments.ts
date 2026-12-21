import type {
  BillingInterval,
  QuotationPaymentIssue,
  QuotationPaymentStatus,
} from "@/types";

/** "for the first month": the quotation link takes the first period only (later ones are invoiced). */
export const FIRST_PERIOD_WORDS: Record<BillingInterval, string | null> = {
  ONE_TIME: null,
  MONTHLY: "for the first month",
  QUARTERLY: "for the first quarter",
  YEARLY: "for the first year",
};

/** Staff wording for one payment attempt. */
export const PAYMENT_STATUS_LABEL: Record<QuotationPaymentStatus, string> = {
  OPEN: "Waiting for payment",
  PROCESSING: "Being confirmed",
  PAID: "Paid",
  FAILED: "Failed",
  EXPIRED: "Not completed",
};

/** What to tell staff when a payment needs a person to look at it. */
export const PAYMENT_ISSUE_TEXT: Record<QuotationPaymentIssue, string> = {
  DUPLICATE: "Two payments arrived for this quotation. Check them in Stripe.",
  AMOUNT_MISMATCH:
    "The amount received is not the amount of the quotation. Check it in Stripe.",
  DEAL_CLOSED:
    "This payment arrived after the deal was closed. Check it in Stripe.",
};

/** Attempts that never took money; they sit behind "Show earlier attempts". */
export function isUnpaidAttempt(status: QuotationPaymentStatus): boolean {
  return status === "OPEN" || status === "FAILED" || status === "EXPIRED";
}

/** True only for a full https address: the one kind the page may send the browser to. */
export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}
