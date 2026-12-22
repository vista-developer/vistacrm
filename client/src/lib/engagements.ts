import { addDays, addMonths, format, subDays } from "date-fns";
import { parseDay } from "@/components/common/DatePicker";
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import type {
  BillingInterval,
  ClientStatus,
  EngagementStatus,
  OnboardingBlocker,
} from "@/types";

export const CLIENT_STATUS_LABEL: Record<ClientStatus, string> = {
  SETTING_UP: "Waiting for first payment",
  ACTIVE: "Active",
  PAUSED: "Paused",
  CHURNED: "Churned",
};

export const CLIENT_STATUS_ITEMS = (
  Object.keys(CLIENT_STATUS_LABEL) as ClientStatus[]
).map((value) => ({ value, label: CLIENT_STATUS_LABEL[value] }));

export const ENGAGEMENT_STATUS_LABEL: Record<EngagementStatus, string> = {
  PENDING: "Waiting for first payment",
  ACTIVE: "Active",
  PAUSED: "Paused",
  ENDED: "Ended",
};

/** Why a client cannot be set up from this deal, in words. */
export const ONBOARDING_BLOCKER_TEXT: Record<OnboardingBlocker, string> = {
  NO_ACCEPTED_QUOTATION: "Accept a quotation on this deal first.",
  ALREADY_SET_UP: "This client is already set up.",
  DEAL_LOST: "This deal is closed.",
  DEAL_ARCHIVED: "This deal is archived.",
  COMPANY_ARCHIVED: "This company is archived.",
  NO_CONTACT_ACCESS:
    "You need access to contacts to choose who gets the bills. Ask an admin.",
};

/** Billing choices shown in the Clients filter. */
export const CLIENT_INTERVAL_ITEMS = (
  ["ONE_TIME", "MONTHLY", "QUARTERLY", "YEARLY"] as const
).map((value) => ({ value, label: BILLING_INTERVAL_LABEL[value] }));

const MONTHS: Record<BillingInterval, number> = {
  ONE_TIME: 0,
  MONTHLY: 1,
  QUARTERLY: 3,
  YEARLY: 12,
};

/**
 * Last day of the first period for a start date, as the server works it out ("1 Jan" gives
 * "31 Jan", "31 Jan" gives "27 Feb"). Null for one-time work. Only a preview: the server decides.
 */
export function firstPeriodEnd(
  start: string,
  interval: BillingInterval,
): string | null {
  const date = parseDay(start);
  if (!date || interval === "ONE_TIME") return null;
  return format(subDays(addMonths(date, MONTHS[interval]), 1), "yyyy-MM-dd");
}

/** "yyyy-MM-dd" one day after another day. */
export function dayAfter(day: string): string | null {
  const date = parseDay(day);
  return date ? format(addDays(date, 1), "yyyy-MM-dd") : null;
}

/** "1 Jan 2027" from "2027-01-01", never through UTC. */
export function shortDay(day: string): string {
  const date = parseDay(day);
  return date ? format(date, "d MMM yyyy") : day;
}

/** The note when the first proforma asks for another amount than the quotation (plan 21, 5.5). */
export function differentAmountText(number: string): string {
  return `The first proforma ${number} asks for a different amount. Cancel it and create a new one.`;
}
