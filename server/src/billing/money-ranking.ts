/**
 * Money received ranked by client or by staff (plan 26 A2.11). Pure: the
 * payments service reads the sums per deal and currency, this folds deals into
 * clients or owners, ranks them per currency and compares with the period
 * before. Amounts stay `Decimal`, per currency, strings out; nothing is added
 * across currencies.
 */
import { Prisma } from '../generated/prisma/client';
import { fixed } from './engagement-views';
import { changePercent, currencyOrder } from './money-received';

const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});

/** Live payments of one deal in one currency. */
export type DealMoney = {
  dealId: string;
  currency: string;
  amount: Prisma.Decimal;
  payments: number;
};

export type DealFacts = {
  account: { id: string; name: string };
  owner: { id: string; name: string; active: boolean };
};

export type ClientRank = {
  currency: string;
  rows: {
    account: { id: string; name: string };
    amount: string;
    payments: number;
  }[];
};

export type StaffRank = {
  currency: string;
  rows: {
    owner: { id: string; name: string; active: boolean };
    amount: string;
    previous: string;
    changePercent: number | null;
  }[];
};

type Entity = { id: string; name: string };

/** Sums per currency and entity (client or owner), from deal rows. */
function sumBy<T extends Entity>(
  rows: readonly DealMoney[],
  deals: ReadonlyMap<string, DealFacts>,
  pick: (facts: DealFacts) => T,
): Map<
  string,
  Map<string, { entity: T; amount: Prisma.Decimal; payments: number }>
> {
  const out = new Map<
    string,
    Map<string, { entity: T; amount: Prisma.Decimal; payments: number }>
  >();
  for (const row of rows) {
    const facts = deals.get(row.dealId);
    if (facts === undefined) continue;
    const entity = pick(facts);
    const byEntity =
      out.get(row.currency) ??
      new Map<
        string,
        { entity: T; amount: Prisma.Decimal; payments: number }
      >();
    const sum = byEntity.get(entity.id) ?? {
      entity,
      amount: new D(0),
      payments: 0,
    };
    sum.amount = sum.amount.plus(new D(row.amount.toString()));
    sum.payments += row.payments;
    byEntity.set(entity.id, sum);
    out.set(row.currency, byEntity);
  }
  return out;
}

function byAmount<T extends { amount: Prisma.Decimal; entity: Entity }>(
  a: T,
  b: T,
): number {
  return (
    b.amount.comparedTo(a.amount) ||
    a.entity.name.localeCompare(b.entity.name) ||
    a.entity.id.localeCompare(b.entity.id)
  );
}

/** The top `max` clients per currency, most money first. */
export function rankClients(
  rows: readonly DealMoney[],
  deals: ReadonlyMap<string, DealFacts>,
  companyCurrency: string,
  max: number,
): ClientRank[] {
  const sums = sumBy(rows, deals, (facts) => facts.account);
  return currencyOrder(sums.keys(), companyCurrency).map((currency) => ({
    currency,
    rows: [...(sums.get(currency)?.values() ?? [])]
      .sort(byAmount)
      .slice(0, max)
      .map((sum) => ({
        account: sum.entity,
        amount: fixed(sum.amount, currency),
        payments: sum.payments,
      })),
  }));
}

/**
 * The top `max` owners per currency by the current period, each with the
 * previous period's amount and the change in whole percent (null when the
 * previous amount is 0). Owners with money only in the previous period are not
 * ranked.
 */
export function rankStaff(
  current: readonly DealMoney[],
  previous: readonly DealMoney[],
  deals: ReadonlyMap<string, DealFacts>,
  companyCurrency: string,
  max: number,
): StaffRank[] {
  const now = sumBy(current, deals, (facts) => ({
    id: facts.owner.id,
    name: facts.owner.name,
    active: facts.owner.active,
  }));
  const before = sumBy(previous, deals, (facts) => facts.owner);
  return currencyOrder(now.keys(), companyCurrency).map((currency) => ({
    currency,
    rows: [...(now.get(currency)?.values() ?? [])]
      .sort(byAmount)
      .slice(0, max)
      .map((sum) => {
        const last =
          before.get(currency)?.get(sum.entity.id)?.amount ?? new D(0);
        return {
          owner: sum.entity,
          amount: fixed(sum.amount, currency),
          previous: fixed(last, currency),
          changePercent: changePercent(sum.amount, last),
        };
      }),
  }));
}
