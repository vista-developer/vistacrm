/**
 * The rules of billing periods and payments (plan 22, 5.3 and 5.7). Pure: the
 * services load the facts, this decides. Dates are `YYYY-MM-DD` company dates;
 * money is `Prisma.Decimal`, never a float.
 */
import { addLocalDays } from '../common/company-time';
import type { AgeingBucket } from '../common/constants';
import {
  Prisma,
  type BillingCycleStatus,
  type BillingInterval,
} from '../generated/prisma/client';
import { dayAfter, periodEndOf } from '../sales-documents/period';

/**
 * The status a period shows from what was paid. Never set by hand
 * (invariant): `BillingCycle_status_paid` backs this in the database.
 */
export function statusFromPaid(
  paid: Prisma.Decimal,
  amount: Prisma.Decimal,
): Exclude<BillingCycleStatus, 'WAIVED'> {
  if (paid.lte(0)) return 'UNPAID';
  return paid.gte(amount) ? 'PAID' : 'PARTIAL';
}

/** What is left to pay, never below zero. */
export function outstandingOf(
  amount: Prisma.Decimal,
  paid: Prisma.Decimal,
): Prisma.Decimal {
  const left = amount.minus(paid);
  return left.isNegative() ? new Prisma.Decimal(0) : left;
}

/** Not paid in full and the due day has passed (company calendar). */
export function isOverdue(
  status: BillingCycleStatus,
  dueDate: string,
  today: string,
): boolean {
  return (status === 'UNPAID' || status === 'PARTIAL') && dueDate < today;
}

export type DueBucket = 'OVERDUE' | 'NEXT_30_DAYS' | 'LATER';

/** Where an unpaid period sits against today, for the filters and the summary. */
export function dueBucket(dueDate: string, today: string): DueBucket {
  if (dueDate < today) return 'OVERDUE';
  return dueDate <= addLocalDays(today, 30) ? 'NEXT_30_DAYS' : 'LATER';
}

export type PlannedPeriod = {
  sequence: number;
  periodStart: string;
  periodEnd: string;
  /** The first day of the period: paid in advance. */
  dueDate: string;
};

/**
 * The periods a recurring engagement is missing: each starts the day after the
 * latest one ends, while its start is no later than today plus the lead days
 * and no later than the end date, at most `cap` per run. Missed periods since
 * the start date are generated too. One-time work has none.
 */
export function periodsToGenerate(input: {
  interval: BillingInterval;
  latestPeriodEnd: string | null;
  latestSequence: number;
  endDate: string | null;
  today: string;
  leadDays: number;
  cap: number;
}): PlannedPeriod[] {
  const out: PlannedPeriod[] = [];
  if (input.interval === 'ONE_TIME' || input.latestPeriodEnd === null) {
    return out;
  }
  const horizon = addLocalDays(input.today, input.leadDays);
  let start = dayAfter(input.latestPeriodEnd);
  let sequence = input.latestSequence;
  while (out.length < input.cap) {
    if (start > horizon) break;
    if (input.endDate !== null && start > input.endDate) break;
    const end = periodEndOf(start, input.interval);
    if (end === null) break;
    sequence += 1;
    out.push({ sequence, periodStart: start, periodEnd: end, dueDate: start });
    start = dayAfter(end);
  }
  return out;
}

export type FitProblem = 'CURRENCY' | 'AMOUNT' | 'SETTLED';

/**
 * Whether a payment can go on a period: same currency, the period is not paid
 * or waived, and the amount is above zero and not above what is left. All
 * `Decimal`, so no drift.
 */
export function fitProblem(
  period: {
    currency: string;
    amount: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    status: BillingCycleStatus;
  },
  payment: { currency: string; amount: Prisma.Decimal },
): FitProblem | null {
  if (period.currency !== payment.currency) return 'CURRENCY';
  if (period.status === 'PAID' || period.status === 'WAIVED') return 'SETTLED';
  if (
    payment.amount.lte(0) ||
    payment.amount.gt(outstandingOf(period.amount, period.paidAmount))
  ) {
    return 'AMOUNT';
  }
  return null;
}

/** A range of company days; the same shape the list filters turn into a where. */
export type DayRange = { gte?: string; lte?: string; lt?: string };

/**
 * The receivables ageing bucket of an open period (plan 26 B.5.2), by its due
 * day against company today. A due day of today or later is not due yet; the
 * four late buckets are 1 to 30, 31 to 60, 61 to 90 and over 90 days late.
 */
export function ageingBucket(due: string, today: string): AgeingBucket {
  if (due >= today) return 'NOT_DUE';
  if (due >= addLocalDays(today, -30)) return 'LATE_1_30';
  if (due >= addLocalDays(today, -60)) return 'LATE_31_60';
  if (due >= addLocalDays(today, -90)) return 'LATE_61_90';
  return 'LATE_OVER_90';
}

/**
 * The due days `ageingBucket` puts in a bucket, for the billing list's `due`
 * filter, so the list and the report cannot disagree.
 */
export function ageingRange(bucket: AgeingBucket, today: string): DayRange {
  switch (bucket) {
    case 'NOT_DUE':
      return { gte: today };
    case 'LATE_1_30':
      return { gte: addLocalDays(today, -30), lte: addLocalDays(today, -1) };
    case 'LATE_31_60':
      return { gte: addLocalDays(today, -60), lte: addLocalDays(today, -31) };
    case 'LATE_61_90':
      return { gte: addLocalDays(today, -90), lte: addLocalDays(today, -61) };
    case 'LATE_OVER_90':
      return { lt: addLocalDays(today, -90) };
    default: {
      const unreachable: never = bucket;
      return unreachable;
    }
  }
}
