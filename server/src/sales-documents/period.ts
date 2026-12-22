/**
 * Calendar maths on `YYYY-MM-DD` strings for billing periods (plans 20 and 21).
 * Pure: no clock, no time zone. Proformas and billing both use it.
 */
import { parseLocalDate } from '../common/company-time';
import type { BillingInterval } from '../generated/prisma/client';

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

/** The first day of the next period: the day after the last live one. */
export function dayAfter(day: string): string {
  const parsed = parseLocalDate(day);
  if (parsed === null) throw new RangeError('Invalid calendar date');
  return format(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day) + 86_400_000,
  );
}
