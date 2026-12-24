/**
 * Pure helpers of the Money report (plan 26 B.4.2): the totals of the period
 * from the month cells, and the list of every currency any figure uses.
 */
import { Prisma } from '../generated/prisma/client';
import { fixed } from '../billing/engagement-views';
import { currencyOrder } from '../billing/money-received';
import type { MoneyCell, MoneyMonth } from '../billing/money-months';

const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});

/**
 * One cell per currency over the whole period: the month cells added in
 * `Decimal` (the cells are exact amounts of that currency, so nothing is
 * rounded twice). Currencies in the order the months use.
 */
export function periodTotals(months: readonly MoneyMonth[]): MoneyCell[] {
  const sums = new Map<
    string,
    {
      received: Prisma.Decimal;
      payments: number;
      net: Prisma.Decimal;
      vat: Prisma.Decimal;
      invoices: number;
    }
  >();
  for (const month of months) {
    for (const cell of month.byCurrency) {
      const sum = sums.get(cell.currency) ?? {
        received: new D(0),
        payments: 0,
        net: new D(0),
        vat: new D(0),
        invoices: 0,
      };
      sum.received = sum.received.plus(new D(cell.received));
      sum.payments += cell.payments;
      sum.net = sum.net.plus(new D(cell.invoicedNet));
      sum.vat = sum.vat.plus(new D(cell.invoicedVat));
      sum.invoices += cell.invoices;
      sums.set(cell.currency, sum);
    }
  }
  return [...sums.entries()].map(([currency, sum]) => ({
    currency,
    received: fixed(sum.received, currency),
    payments: sum.payments,
    invoicedNet: fixed(sum.net, currency),
    invoicedVat: fixed(sum.vat, currency),
    invoicedTotal: fixed(sum.net.plus(sum.vat), currency),
    invoices: sum.invoices,
  }));
}

/** Every currency used by any figure, the company currency first, then A to Z. */
export function reportCurrencies(
  companyCurrency: string,
  ...groups: readonly (readonly string[])[]
): string[] {
  return currencyOrder(
    groups.flatMap((group) => group),
    companyCurrency,
  );
}
