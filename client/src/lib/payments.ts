import type {
  QuotationPaymentIssue,
  QuotationPaymentStatus,
} from "@/types";

/** The kind of document a payment attempt belongs to, for staff wording. */
export type PaymentDocumentWord = "quotation" | "proforma";

/** Staff wording for one payment attempt. */
export const PAYMENT_STATUS_LABEL: Record<QuotationPaymentStatus, string> = {
  OPEN: "Waiting for payment",
  PROCESSING: "Being confirmed",
  PAID: "Paid",
  FAILED: "Failed",
  EXPIRED: "Not completed",
};

/** What to tell staff when a payment needs a person to look at it. */
export function paymentIssueText(
  issue: QuotationPaymentIssue,
  word: PaymentDocumentWord,
): string {
  switch (issue) {
    case "DUPLICATE":
      return `This payment arrived after the ${word} was already paid. Check it in Stripe.`;
    case "AMOUNT_MISMATCH":
      return `The amount received is not the amount of the ${word}. Check it in Stripe.`;
    case "DEAL_CLOSED":
      return word === "proforma"
        ? "This payment arrived after the proforma was cancelled or the deal was closed. Check it in Stripe."
        : "This payment arrived after the deal was closed. Check it in Stripe.";
  }
}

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
