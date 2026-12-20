/** Pure text formatting for the document: no floats, no locale tables. */
import type { BillingInterval } from '../generated/prisma/client';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** `5250.5` text `"5250.50"` becomes `"5,250.50"`; strings only. */
export function groupDigits(amount: string): string {
  const [whole = '0', fraction] = amount.split('.');
  const negative = whole.startsWith('-');
  const digits = negative ? whole.slice(1) : whole;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${grouped}${fraction === undefined ? '' : `.${fraction}`}`;
}

/** `"AED 5,250.00"`. */
export function money(amount: string, currency: string): string {
  return `${currency} ${groupDigits(amount)}`;
}

/** `2026-12-19` becomes `19 Dec 2026`; anything else is returned as it came. */
export function longDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return day;
  const month = MONTHS[Number(match[2]) - 1];
  if (month === undefined) return day;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

/** "per month" and so on; null for a one-time price. */
export function periodWords(interval: BillingInterval): string | null {
  switch (interval) {
    case 'ONE_TIME':
      return null;
    case 'MONTHLY':
      return 'per month';
    case 'QUARTERLY':
      return 'per quarter';
    case 'YEARLY':
      return 'per year';
    default: {
      const unreachable: never = interval;
      return unreachable;
    }
  }
}

/** Percent without trailing zeros: "5.00" -> "5", "7.50" -> "7.5". */
export function percent(rate: string): string {
  return rate.includes('.') ? rate.replace(/\.?0+$/, '') : rate;
}

/** A quantity without needless zeros: "2.00" -> "2", "2.50" -> "2.5". */
export function quantityText(quantity: string): string {
  return percent(quantity);
}

/** `2026-12-19` as `19/12/2026`, the order of the firm's own quotations; anything else as it came. */
export function slashDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return day;
  return `${match[3]}/${match[2]}/${match[1]}`;
}
