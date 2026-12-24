/**
 * The 12-month money series (plan 26 A2.4.2). Pure: days of live payments and
 * of live tax invoices are rolled up into `YYYY-MM` keys taken from the stored
 * DATE strings (no time zone conversion), per currency, in `Decimal`.
 */
import { Prisma } from '../generated/prisma/client';
import { currencyOrder, type DayMoney } from './money-received';
import { fixed } from './engagement-views';

const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});

/** One group of live tax invoices: issued on one day in one currency. */
export type DayInvoiced = {
  day: string;
  currency: string;
  net: Prisma.Decimal;
  vat: Prisma.Decimal;
  invoices: number;
};

export type MoneyCell = {
  currency: string;
  received: string;
  payments: number;
  invoicedNet: string;
  invoicedVat: string;
  invoicedTotal: string;
  invoices: number;
};

export type MoneyMonth = { month: string; byCurrency: MoneyCell[] };

/** `count` month keys, oldest first, ending with the month of `to`. */
export function monthKeys(to: string, count: number): string[] {
  const year = Number(to.slice(0, 4));
  const month = Number(to.slice(5, 7));
  const keys: string[] = [];
  for (let back = count - 1; back >= 0; back -= 1) {
    const index = year * 12 + (month - 1) - back;
    const y = Math.floor(index / 12);
    const m = (index % 12) + 1;
    keys.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
  }
  return keys;
}

type Sum = {
  received: Prisma.Decimal;
  payments: number;
  net: Prisma.Decimal;
  vat: Prisma.Decimal;
  invoices: number;
};

const empty = (): Sum => ({
  received: new D(0),
  payments: 0,
  net: new D(0),
  vat: new D(0),
  invoices: 0,
});

/**
 * Every month from `monthKeys` holds one cell for every currency that has any
 * figure in the window (zeros where there is none), so a chart never has gaps
 * to fill. Rows outside the window are ignored.
 */
export function moneyMonths(
  to: string,
  count: number,
  received: readonly DayMoney[],
  invoiced: readonly DayInvoiced[],
  companyCurrency: string,
): { currencies: string[]; months: MoneyMonth[] } {
  const keys = monthKeys(to, count);
  const inWindow = new Set(keys);
  const sums = new Map<string, Sum>();
  const currencies = new Set<string>();
  const sumOf = (month: string, currency: string): Sum => {
    const key = `${month}|${currency}`;
    const found = sums.get(key);
    if (found !== undefined) return found;
    const created = empty();
    sums.set(key, created);
    return created;
  };
  for (const row of received) {
    const month = row.day.slice(0, 7);
    if (!inWindow.has(month)) continue;
    const sum = sumOf(month, row.currency);
    sum.received = sum.received.plus(row.amount);
    sum.payments += row.payments;
    currencies.add(row.currency);
  }
  for (const row of invoiced) {
    const month = row.day.slice(0, 7);
    if (!inWindow.has(month)) continue;
    const sum = sumOf(month, row.currency);
    sum.net = sum.net.plus(row.net);
    sum.vat = sum.vat.plus(row.vat);
    sum.invoices += row.invoices;
    currencies.add(row.currency);
  }
  const ordered = currencyOrder(currencies, companyCurrency);
  return {
    currencies: ordered,
    months: keys.map((month) => ({
      month,
      byCurrency: ordered.map((currency) => {
        const sum = sums.get(`${month}|${currency}`) ?? empty();
        return {
          currency,
          received: fixed(sum.received, currency),
          payments: sum.payments,
          invoicedNet: fixed(sum.net, currency),
          invoicedVat: fixed(sum.vat, currency),
          invoicedTotal: fixed(sum.net.plus(sum.vat), currency),
          invoices: sum.invoices,
        };
      }),
    })),
  };
}

export type MoneyTotals = {
  months: 6 | 12;
  byCurrency: { currency: string; received: string; invoiced: string }[];
};

/**
 * Totals of the buckets the chart shows for its two ranges: the last 6 months
 * and all 12. `invoiced` is net + VAT, the same basis as the chart's invoiced
 * bars. A currency with nothing in the range is left out; order follows the
 * order of the cells in `months` (company currency first, then A to Z).
 */
export function moneyTotals(months: readonly MoneyMonth[]): MoneyTotals[] {
  return ([6, 12] as const).map((count) => {
    const sums = new Map<
      string,
      { received: Prisma.Decimal; invoiced: Prisma.Decimal }
    >();
    for (const month of months.slice(-count)) {
      for (const cell of month.byCurrency) {
        const sum = sums.get(cell.currency) ?? {
          received: new D(0),
          invoiced: new D(0),
        };
        sum.received = sum.received.plus(new D(cell.received));
        sum.invoiced = sum.invoiced.plus(new D(cell.invoicedTotal));
        sums.set(cell.currency, sum);
      }
    }
    return {
      months: count,
      byCurrency: [...sums.entries()]
        .filter(([, sum]) => !sum.received.isZero() || !sum.invoiced.isZero())
        .map(([currency, sum]) => ({
          currency,
          received: fixed(sum.received, currency),
          invoiced: fixed(sum.invoiced, currency),
        })),
    };
  });
}
