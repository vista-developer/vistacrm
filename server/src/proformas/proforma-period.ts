/**
 * What period a proforma charges (plan 20, 5.2). Pure calendar maths on
 * `YYYY-MM-DD` strings; no clock, no time zone.
 */
import { parseLocalDate } from '../common/company-time';
import type { BillingInterval } from '../generated/prisma/client';
import { longDate } from '../document-html/format';

const MONTHS: Record<BillingInterval, number | null> = {
  ONE_TIME: null,
  MONTHLY: 1,
  QUARTERLY: 3,
  YEARLY: 12,
};

/** Months in one period of the interval; null for one-time work. */
export function monthsIn(interval: BillingInterval): number | null {
  return MONTHS[interval];
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

function format(ms: number): string {
  const date = new Date(ms);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
}

/**
 * The last day of the period that starts on `start`: the start plus 1, 3 or 12
 * calendar months, moved back to the last day of a short month, minus one day.
 * 1 Jan gives 31 Jan; 31 Jan gives 27 Feb (28 Feb in a leap year, minus one).
 * Null for a start that is not a real date or for one-time work.
 */
export function periodEndOf(
  start: string,
  interval: BillingInterval,
): string | null {
  const months = monthsIn(interval);
  const day = parseLocalDate(start);
  if (months === null || day === null) return null;
  const total = day.year * 12 + (day.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total % 12;
  const lastOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const next = Date.UTC(year, month, Math.min(day.day, lastOfMonth));
  return format(next - 86_400_000);
}

/** Two periods share at least one day. Both ends are inclusive. */
export function periodsOverlap(
  a: { start: string; end: string },
  b: { start: string; end: string },
): boolean {
  return a.start <= b.end && a.end >= b.start;
}

/** The first day of the next period: the day after the last live one. */
export function dayAfter(day: string): string {
  const parsed = parseLocalDate(day);
  if (parsed === null) throw new RangeError('Invalid calendar date');
  return format(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day) + 86_400_000,
  );
}

/**
 * "First month" (quarter, year), "1 Jan 2027 to 31 Jan 2027", or null for
 * one-time work, which has nothing to say about a period.
 */
export function periodText(input: {
  purpose: 'FIRST_PAYMENT' | 'LATER_PERIOD';
  billingInterval: BillingInterval;
  periodStart: string | null;
  periodEnd: string | null;
}): string | null {
  if (input.purpose === 'LATER_PERIOD') {
    if (input.periodStart === null || input.periodEnd === null) return null;
    return `${longDate(input.periodStart)} to ${longDate(input.periodEnd)}`;
  }
  switch (input.billingInterval) {
    case 'ONE_TIME':
      return null;
    case 'MONTHLY':
      return 'First month';
    case 'QUARTERLY':
      return 'First quarter';
    case 'YEARLY':
      return 'First year';
    default: {
      const unreachable: never = input.billingInterval;
      return unreachable;
    }
  }
}
