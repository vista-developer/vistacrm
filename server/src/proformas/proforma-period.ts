/**
 * What period a proforma charges (plan 20, 5.2). Pure calendar maths on
 * `YYYY-MM-DD` strings; no clock, no time zone.
 */
import type { BillingInterval } from '../generated/prisma/client';
import { longDate } from '../document-html/format';
import { dayAfter, monthsIn, periodEndOf } from '../sales-documents/period';

export { dayAfter, monthsIn, periodEndOf };

/** Two periods share at least one day. Both ends are inclusive. */
export function periodsOverlap(
  a: { start: string; end: string },
  b: { start: string; end: string },
): boolean {
  return a.start <= b.end && a.end >= b.start;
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
