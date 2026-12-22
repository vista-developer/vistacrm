/**
 * The rules of a client setup (plan 21, 5.3 to 5.7). Pure: the service loads
 * the facts, this decides. Dates are `YYYY-MM-DD` company dates; money is
 * `Prisma.Decimal`, never a float.
 */
import { addLocalDays } from '../common/company-time';
import { ONBOARDING_START_RANGE_DAYS } from '../common/constants';
import {
  Prisma,
  type BillingInterval,
  type EngagementStatus,
  type PipelineStageType,
} from '../generated/prisma/client';
import { periodEndOf } from '../sales-documents/period';
import type { OnboardingBlocker } from './engagements.types';

export const MSG_START_RANGE = 'Choose a date within a year of today';
export const MSG_ONE_TIME_END = 'One-time work has no end date';
export const MSG_END_BEFORE_PERIOD =
  'The end date must be after the first period ends';

/** The first period of a setup. */
export type FirstPeriod = {
  periodStart: string;
  /** Null exactly for one-time work. */
  periodEnd: string | null;
  /** The first day of the period: paid in advance (Q6). */
  dueDate: string;
};

export function firstPeriodOf(
  startDate: string,
  interval: BillingInterval,
): FirstPeriod {
  return {
    periodStart: startDate,
    periodEnd: periodEndOf(startDate, interval),
    dueDate: startDate,
  };
}

/** Today minus and plus a year. */
export function startDateRange(today: string): { min: string; max: string } {
  return {
    min: addLocalDays(today, -ONBOARDING_START_RANGE_DAYS),
    max: addLocalDays(today, ONBOARDING_START_RANGE_DAYS),
  };
}

/** The message for a start date outside the range, or null. */
export function startDateProblem(
  startDate: string,
  today: string,
): string | null {
  const range = startDateRange(today);
  return startDate < range.min || startDate > range.max
    ? MSG_START_RANGE
    : null;
}

/**
 * The message for an end date, or null. One-time work has none; recurring
 * work may end on or after the last day of its first period.
 */
export function endDateProblem(
  endDate: string | null,
  startDate: string,
  interval: BillingInterval,
): string | null {
  if (endDate === null) return null;
  const first = firstPeriodOf(startDate, interval);
  if (first.periodEnd === null) return MSG_ONE_TIME_END;
  return endDate < first.periodEnd ? MSG_END_BEFORE_PERIOD : null;
}

/** The accepted quotation's money, as the engagement and its first period copy it. */
export type SourceAmounts = {
  vatRate: Prisma.Decimal;
  netAmount: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  amount: Prisma.Decimal;
};

/**
 * Net is the total less the VAT, so the three always add up. All Decimal; the
 * strings are the stored quotation figures, two decimals.
 */
export function amountsFromSource(source: {
  vatRate: string;
  vatAmount: string;
  total: string;
}): SourceAmounts {
  const amount = new Prisma.Decimal(source.total);
  const vatAmount = new Prisma.Decimal(source.vatAmount);
  return {
    vatRate: new Prisma.Decimal(source.vatRate),
    netAmount: amount.minus(vatAmount),
    vatAmount,
    amount,
  };
}

/**
 * Whether the deal's live first-payment proforma bills the first period: it
 * must be a draft or a sent one (never cancelled) asking the same currency and
 * total as the period.
 */
export function proformaJoins(
  proforma: {
    status: string;
    currency: string;
    total: Prisma.Decimal;
  } | null,
  period: { currency: string; amount: Prisma.Decimal },
): boolean {
  if (proforma === null) return false;
  if (proforma.status !== 'DRAFT' && proforma.status !== 'SENT') return false;
  return (
    proforma.currency === period.currency &&
    proforma.total.equals(period.amount)
  );
}

/** Why a setup cannot start, in the order the sheet words it; null when it can. */
export function onboardingBlocker(facts: {
  alreadySetUp: boolean;
  dealArchived: boolean;
  stageType: PipelineStageType;
  companyArchived: boolean;
  hasAcceptedQuotation: boolean;
  /** CONTACTS view: needed to tick billing contacts. */
  canViewContacts: boolean;
}): OnboardingBlocker | null {
  if (facts.alreadySetUp) return 'ALREADY_SET_UP';
  if (facts.dealArchived) return 'DEAL_ARCHIVED';
  if (facts.stageType === 'LOST') return 'DEAL_LOST';
  if (facts.companyArchived) return 'COMPANY_ARCHIVED';
  if (!facts.hasAcceptedQuotation) return 'NO_ACCEPTED_QUOTATION';
  if (!facts.canViewContacts) return 'NO_CONTACT_ACCESS';
  return null;
}

/** What the reader may do to a setup. Every route checks again. */
export function engagementActions(
  can: { edit: boolean; delete: boolean },
  status: EngagementStatus,
  paymentArrived: boolean,
): { edit: boolean; cancel: boolean } {
  const pending = status === 'PENDING';
  return {
    edit: can.edit && pending,
    cancel: can.delete && pending && !paymentArrived,
  };
}

/** The same text for a first payment already in, whatever the route. */
export function paymentArrived(state: 'NONE' | 'PROCESSING' | 'PAID'): boolean {
  return state !== 'NONE';
}

/** Two sorted lists hold the same values. */
export function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}
