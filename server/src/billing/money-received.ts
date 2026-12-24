/**
 * Money received this month against last month to date (plan 26 A2.4.1). Pure:
 * the payments service reads the sums per day and currency, this splits them
 * by the stored DATE string, so no time zone ever moves a payment to another
 * month. Amounts stay `Decimal` and are never added across currencies.
 */
import { Prisma } from '../generated/prisma/client';
import { fixed } from './engagement-views';

const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});

/** One group of live payments: the money that arrived on one day in one currency. */
export type DayMoney = {
  /** Company date, `YYYY-MM-DD`. */
  day: string;
  currency: string;
  amount: Prisma.Decimal;
  payments: number;
};

export type MoneyReceivedLine = {
  currency: string;
  thisMonth: string;
  payments: number;
  lastMonthToDate: string;
  /** Whole percent, half up; null when last month to date is 0. */
  changePercent: number | null;
};

/** The company currency first, then A to Z. */
export function currencyOrder(
  currencies: Iterable<string>,
  companyCurrency: string,
): string[] {
  return [...new Set(currencies)].sort((a, b) => {
    if (a === companyCurrency) return b === companyCurrency ? 0 : -1;
    if (b === companyCurrency) return 1;
    return a.localeCompare(b);
  });
}

/** (this - last) / last x 100 in `Decimal`, half up to a whole number; null when last is 0. */
export function changePercent(
  thisMonth: Prisma.Decimal,
  lastMonth: Prisma.Decimal,
): number | null {
  const last = new D(lastMonth.toString());
  if (last.isZero()) return null;
  return new D(thisMonth.toString())
    .minus(last)
    .dividedBy(last)
    .times(100)
    .toDecimalPlaces(0, D.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Splits the by-day rows into this month so far and last month up to the same
 * day. Days outside both windows, and days after `today`, are ignored.
 */
export function moneyReceivedLines(
  rows: readonly DayMoney[],
  window: {
    today: string;
    monthStart: string;
    lastMonthStart: string;
    lastMonthSameDay: string;
  },
  companyCurrency: string,
): MoneyReceivedLine[] {
  const sums = new Map<
    string,
    { thisMonth: Prisma.Decimal; payments: number; last: Prisma.Decimal }
  >();
  for (const row of rows) {
    const inThis = row.day >= window.monthStart && row.day <= window.today;
    const inLast =
      row.day >= window.lastMonthStart && row.day <= window.lastMonthSameDay;
    if (!inThis && !inLast) continue;
    const sum = sums.get(row.currency) ?? {
      thisMonth: new D(0),
      payments: 0,
      last: new D(0),
    };
    if (inThis) {
      sum.thisMonth = sum.thisMonth.plus(row.amount);
      sum.payments += row.payments;
    } else {
      sum.last = sum.last.plus(row.amount);
    }
    sums.set(row.currency, sum);
  }
  return currencyOrder(sums.keys(), companyCurrency).map((currency) => {
    const sum = sums.get(currency);
    const thisMonth = sum?.thisMonth ?? new D(0);
    const last = sum?.last ?? new D(0);
    return {
      currency,
      thisMonth: fixed(thisMonth, currency),
      payments: sum?.payments ?? 0,
      lastMonthToDate: fixed(last, currency),
      changePercent: changePercent(thisMonth, last),
    };
  });
}
