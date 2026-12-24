/**
 * Open-deal money for the dashboard (plan 26, 5.2). Pure: the service reads the
 * sums per stage, currency and billing interval, this weighs them. A deal stores
 * the price of one billing period, so a monthly price is never added to a
 * one-time price, and nothing is added across currencies.
 */
import { Prisma, type BillingInterval } from '../generated/prisma/client';
import { currencyDecimals } from '../settings/currencies';

const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});

export const INTERVAL_ORDER: readonly BillingInterval[] = [
  'ONE_TIME',
  'MONTHLY',
  'QUARTERLY',
  'YEARLY',
];

/** One group of open deals in one stage, as the database summed it. */
export type StageMoney = {
  probability: number;
  currency: string;
  billingInterval: BillingInterval;
  /** Sum of `Deal.netAmount`, null when every deal in the group has no amount. */
  net: Prisma.Decimal | null;
  /** Deals in the group that have an amount. */
  priced: number;
};

/** Mirrored in client/src/types/index.ts. */
export type MoneyByInterval = {
  currency: string;
  billingInterval: BillingInterval;
  /** Sum of the net amounts. */
  value: string;
  /** Sum of net x chance / 100 over the line, rounded once at the end. */
  weighted: string;
  deals: number;
};

function fixedPlaces(value: Prisma.Decimal, currency: string): string {
  return value.toFixed(currencyDecimals(currency) ?? 2);
}

/**
 * One line per currency and billing interval. The weighted shares of the
 * stages are added unrounded and the line is rounded once, half up, to the
 * currency's own decimals. Won and Lost stages are not passed in.
 */
export function moneyLines(groups: readonly StageMoney[]): MoneyByInterval[] {
  const lines = new Map<
    string,
    {
      currency: string;
      billingInterval: BillingInterval;
      value: Prisma.Decimal;
      weighted: Prisma.Decimal;
      deals: number;
    }
  >();
  for (const group of groups) {
    if (group.net === null || group.priced === 0) continue;
    const key = `${group.currency}|${group.billingInterval}`;
    const line = lines.get(key) ?? {
      currency: group.currency,
      billingInterval: group.billingInterval,
      value: new D(0),
      weighted: new D(0),
      deals: 0,
    };
    const share = new D(group.net.toString())
      .times(group.probability)
      .dividedBy(100);
    line.value = line.value.plus(new D(group.net.toString()));
    line.weighted = line.weighted.plus(share);
    line.deals += group.priced;
    lines.set(key, line);
  }
  return [...lines.values()]
    .sort(
      (a, b) =>
        a.currency.localeCompare(b.currency) ||
        INTERVAL_ORDER.indexOf(a.billingInterval) -
          INTERVAL_ORDER.indexOf(b.billingInterval),
    )
    .map((line) => ({
      currency: line.currency,
      billingInterval: line.billingInterval,
      value: fixedPlaces(line.value, line.currency),
      weighted: fixedPlaces(
        line.weighted.toDecimalPlaces(
          currencyDecimals(line.currency) ?? 2,
          D.ROUND_HALF_UP,
        ),
        line.currency,
      ),
      deals: line.deals,
    }));
}

/** One group of open deals as the database summed it, with its stage. */
export type StageGroup = StageMoney & {
  stageId: string;
  /** Every deal in the group, priced or not. */
  deals: number;
};

/** Mirrored in client/src/types/index.ts (plan 26 A2). */
export type StageSummary = {
  stage: {
    id: string;
    name: string;
    probability: number;
    awaitingPayment: boolean;
  };
  deals: number;
  withoutAmount: number;
  /** Weighted rounded once per line, as the totals line does. */
  byCurrency: MoneyByInterval[];
};

/**
 * Open deals per stage, in pipeline order, empty stages included. The groups
 * are the ones the totals are made from, so for every currency and interval
 * the stage `value`s add up to the totals line's `value`. `weighted` is rounded
 * once per line, so stage weighted values can differ from the totals line by
 * a few cents.
 */
export function stageLines(
  stages: readonly {
    id: string;
    name: string;
    probability: number;
    systemKey: string | null;
  }[],
  groups: readonly StageGroup[],
): StageSummary[] {
  return stages.map((stage) => {
    const own = groups.filter((group) => group.stageId === stage.id);
    const deals = own.reduce((sum, group) => sum + group.deals, 0);
    const priced = own.reduce((sum, group) => sum + group.priced, 0);
    return {
      stage: {
        id: stage.id,
        name: stage.name,
        probability: stage.probability,
        awaitingPayment: stage.systemKey === 'AWAITING_PAYMENT',
      },
      deals,
      withoutAmount: deals - priced,
      byCurrency: moneyLines(own),
    };
  });
}
