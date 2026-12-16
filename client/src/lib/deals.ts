import type {
  BillingInterval,
  DealLostReason,
  PipelineStageType,
} from "@/types";

export const DEAL_LOST_REASON_LABEL: Record<DealLostReason, string> = {
  PRICE_TOO_HIGH: "Price too high",
  CHOSE_ANOTHER_FIRM: "Chose another firm",
  NO_RESPONSE: "No response",
  NOT_NEEDED_NOW: "Not needed now",
  SERVICE_NOT_OFFERED: "We don't offer this service",
  OTHER: "Other",
};

export const DEAL_LOST_REASONS = Object.keys(
  DEAL_LOST_REASON_LABEL,
) as DealLostReason[];

export const BILLING_INTERVAL_LABEL: Record<BillingInterval, string> = {
  ONE_TIME: "One-time",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  YEARLY: "Yearly",
};

export const BILLING_INTERVALS = Object.keys(
  BILLING_INTERVAL_LABEL,
) as BillingInterval[];

/** The server's rule for an amount: up to 12 digits and at most 2 decimals. */
export const AMOUNT_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

const dateFormat = new Intl.DateTimeFormat("en-AE", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "YYYY-MM-DD" to a local date, without the time zone shift `new Date("2027-01-05")` has. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function formatDay(day: string): string {
  return dateFormat.format(parseDay(day));
}

/** Past its expected close date while the deal is still open. */
export function isOverdue(
  day: string | null,
  stageType: PipelineStageType,
  archived: boolean,
  now = new Date(),
): boolean {
  if (!day || stageType !== "OPEN" || archived) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return parseDay(day).getTime() < today.getTime();
}

export const NO_COMPANY_ACCESS = "A company you can't see";
export const NO_CONTACT_ACCESS = "A contact you can't see";
