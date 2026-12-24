/**
 * Deals won and lost in a period (plan 26 B.5.2, BQ3). Pure: the service reads
 * the deals closed in the period grouped by stage, owner, currency, billing
 * interval and lost reason, this folds them into the report's figures. A deal
 * stores the price of one billing period, so a monthly price is never added to
 * a one-time price, and nothing is added across currencies. Money stays
 * `Decimal` and goes out as a string with the currency's own decimals.
 */
import { Prisma, type BillingInterval } from '../generated/prisma/client';
import { REPORT_STAFF_ROWS } from '../common/constants';
import { currencyDecimals } from '../settings/currencies';
import { INTERVAL_ORDER } from './pipeline-summary';
import type { DealLostReason } from './deals.types';

const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});

/** One group of deals closed in the period, as the database summed it. */
export type ClosedGroup = {
  stageId: string;
  ownerId: string;
  currency: string;
  billingInterval: BillingInterval;
  lostReason: DealLostReason | null;
  /** Every deal in the group, priced or not. */
  deals: number;
  /** Deals in the group that have an amount. */
  priced: number;
  /** Sum of `Deal.netAmount`; null when no deal in the group has an amount. */
  net: Prisma.Decimal | null;
};

export type ClosedStages = { wonStageId: string; lostStageId: string };

export type ClosedPerson = { id: string; name: string; active: boolean };

/** Mirrored in client/src/types/index.ts. */
export type ClosedValueLine = {
  currency: string;
  billingInterval: BillingInterval;
  value: string;
};

export type ClosedDeals = {
  won: {
    deals: number;
    withoutAmount: number;
    byCurrency: (ClosedValueLine & { deals: number })[];
  };
  lost: {
    deals: number;
    /** Most deals first, then the reason; no reason last. */
    byReason: { reason: DealLostReason | null; deals: number }[];
  };
  /** Whole percent of won / (won + lost), half up; null when both are 0. */
  winRate: number | null;
  /** Won most first, then name; at most `REPORT_STAFF_ROWS`. */
  byOwner: {
    owner: ClosedPerson;
    won: number;
    lost: number;
    wonByCurrency: ClosedValueLine[];
  }[];
};

type Line = {
  currency: string;
  billingInterval: BillingInterval;
  value: Prisma.Decimal;
  deals: number;
};

function lineKey(group: ClosedGroup): string {
  return `${group.currency}|${group.billingInterval}`;
}

function addLine(lines: Map<string, Line>, group: ClosedGroup): void {
  if (group.net === null || group.priced === 0) return;
  const key = lineKey(group);
  const line = lines.get(key) ?? {
    currency: group.currency,
    billingInterval: group.billingInterval,
    value: new D(0),
    deals: 0,
  };
  line.value = line.value.plus(new D(group.net.toString()));
  line.deals += group.priced;
  lines.set(key, line);
}

/** Currency A to Z, then one-time, monthly, quarterly, yearly; rounded once per line. */
function sortedLines(lines: ReadonlyMap<string, Line>): Line[] {
  return [...lines.values()].sort(
    (a, b) =>
      a.currency.localeCompare(b.currency) ||
      INTERVAL_ORDER.indexOf(a.billingInterval) -
        INTERVAL_ORDER.indexOf(b.billingInterval),
  );
}

function valueOf(line: Line): string {
  return line.value.toFixed(currencyDecimals(line.currency) ?? 2);
}

/** Whole percent, half up; null when nothing was closed. */
export function winRateOf(won: number, lost: number): number | null {
  if (won + lost === 0) return null;
  return new D(won)
    .dividedBy(won + lost)
    .times(100)
    .toDecimalPlaces(0, D.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Groups in a stage other than Won or Lost are ignored. An owner with no known
 * name is left out of the rows but still counted in the totals.
 */
export function closedDeals(
  groups: readonly ClosedGroup[],
  stages: ClosedStages,
  owners: ReadonlyMap<string, ClosedPerson>,
): ClosedDeals {
  let won = 0;
  let wonPriced = 0;
  let lost = 0;
  const wonLines = new Map<string, Line>();
  const reasons = new Map<DealLostReason | null, number>();
  const people = new Map<
    string,
    { won: number; lost: number; lines: Map<string, Line> }
  >();
  const personOf = (
    ownerId: string,
  ): { won: number; lost: number; lines: Map<string, Line> } => {
    const found = people.get(ownerId);
    if (found !== undefined) return found;
    const created = { won: 0, lost: 0, lines: new Map<string, Line>() };
    people.set(ownerId, created);
    return created;
  };
  for (const group of groups) {
    if (group.stageId === stages.wonStageId) {
      won += group.deals;
      wonPriced += group.priced;
      addLine(wonLines, group);
      const person = personOf(group.ownerId);
      person.won += group.deals;
      addLine(person.lines, group);
    } else if (group.stageId === stages.lostStageId) {
      lost += group.deals;
      reasons.set(
        group.lostReason,
        (reasons.get(group.lostReason) ?? 0) + group.deals,
      );
      personOf(group.ownerId).lost += group.deals;
    }
  }
  const byReason = [...reasons.entries()]
    .map(([reason, deals]) => ({ reason, deals }))
    .sort(
      (a, b) =>
        b.deals - a.deals ||
        (a.reason === null ? 1 : 0) - (b.reason === null ? 1 : 0) ||
        (a.reason ?? '').localeCompare(b.reason ?? ''),
    );
  const byOwner: ClosedDeals['byOwner'] = [];
  for (const [ownerId, person] of people) {
    const owner = owners.get(ownerId);
    if (owner === undefined || person.won + person.lost === 0) continue;
    byOwner.push({
      owner,
      won: person.won,
      lost: person.lost,
      wonByCurrency: sortedLines(person.lines).map((line) => ({
        currency: line.currency,
        billingInterval: line.billingInterval,
        value: valueOf(line),
      })),
    });
  }
  byOwner.sort(
    (a, b) =>
      b.won - a.won ||
      a.owner.name.localeCompare(b.owner.name) ||
      a.owner.id.localeCompare(b.owner.id),
  );
  return {
    won: {
      deals: won,
      withoutAmount: won - wonPriced,
      byCurrency: sortedLines(wonLines).map((line) => ({
        currency: line.currency,
        billingInterval: line.billingInterval,
        value: valueOf(line),
        deals: line.deals,
      })),
    },
    lost: { deals: lost, byReason },
    winRate: winRateOf(won, lost),
    byOwner: byOwner.slice(0, REPORT_STAFF_ROWS),
  };
}
