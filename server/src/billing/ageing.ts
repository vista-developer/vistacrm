/**
 * Receivables ageing (plan 26 B.5.2). Pure: the service reads the open
 * periods, this puts what is still to pay into the ageing buckets and ranks
 * who owes most. Money stays `Decimal`, per currency, strings out; nothing is
 * added across currencies. "Late" is the four late buckets added on the
 * server, so it equals the receivables summary's `overdue`.
 */
import { AGEING_BUCKETS, type AgeingBucket } from '../common/constants';
import { Prisma } from '../generated/prisma/client';
import { ageingBucket, outstandingOf } from './cycle-rules';
import { fixed } from './engagement-views';
import { currencyOrder } from './money-received';

const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});

/** One open period (unpaid or partly paid). */
export type AgeingRow = {
  currency: string;
  amount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  /** Company date, `YYYY-MM-DD`. */
  dueDate: string;
  client: { id: string; name: string | null };
};

/** Mirrored in client/src/types/index.ts. */
export type AgeingCurrency = {
  currency: string;
  outstanding: string;
  /** The four late buckets, added. */
  late: string;
  periods: number;
  latePeriods: number;
  /** All five, in order, zeros included. */
  buckets: { bucket: AgeingBucket; amount: string; periods: number }[];
};

export type OwingRow = {
  client: { id: string; name: string | null };
  outstanding: string;
  late: string;
  oldestLateDueDate: string | null;
  periods: number;
};

export type Ageing = {
  byCurrency: AgeingCurrency[];
  /** Per currency: late most first, then still to pay, then name. */
  topOwing: { currency: string; rows: OwingRow[] }[];
};

type Sums = {
  outstanding: Prisma.Decimal;
  late: Prisma.Decimal;
  periods: number;
  latePeriods: number;
  buckets: Map<AgeingBucket, { amount: Prisma.Decimal; periods: number }>;
};

type ClientSums = {
  client: { id: string; name: string | null };
  outstanding: Prisma.Decimal;
  late: Prisma.Decimal;
  oldestLate: string | null;
  periods: number;
};

function emptySums(): Sums {
  return {
    outstanding: new D(0),
    late: new D(0),
    periods: 0,
    latePeriods: 0,
    buckets: new Map(
      AGEING_BUCKETS.map((bucket) => [
        bucket,
        { amount: new D(0), periods: 0 },
      ]),
    ),
  };
}

export function foldAgeing(
  rows: readonly AgeingRow[],
  today: string,
  companyCurrency: string,
  maxOwing: number,
): Ageing {
  const byCurrency = new Map<string, Sums>();
  const byClient = new Map<string, Map<string, ClientSums>>();
  for (const row of rows) {
    const left = new D(outstandingOf(row.amount, row.paidAmount).toString());
    const bucket = ageingBucket(row.dueDate, today);
    const isLate = bucket !== 'NOT_DUE';
    const sums = byCurrency.get(row.currency) ?? emptySums();
    sums.outstanding = sums.outstanding.plus(left);
    sums.periods += 1;
    const cell = sums.buckets.get(bucket);
    if (cell !== undefined) {
      cell.amount = cell.amount.plus(left);
      cell.periods += 1;
    }
    if (isLate) {
      sums.late = sums.late.plus(left);
      sums.latePeriods += 1;
    }
    byCurrency.set(row.currency, sums);

    if (left.lte(0)) continue;
    const clients = byClient.get(row.currency) ?? new Map<string, ClientSums>();
    const owing = clients.get(row.client.id) ?? {
      client: row.client,
      outstanding: new D(0),
      late: new D(0),
      oldestLate: null,
      periods: 0,
    };
    owing.outstanding = owing.outstanding.plus(left);
    owing.periods += 1;
    if (isLate) {
      owing.late = owing.late.plus(left);
      if (owing.oldestLate === null || row.dueDate < owing.oldestLate) {
        owing.oldestLate = row.dueDate;
      }
    }
    clients.set(row.client.id, owing);
    byClient.set(row.currency, clients);
  }

  const order = currencyOrder(byCurrency.keys(), companyCurrency);
  return {
    byCurrency: order.map((currency) => {
      const sums = byCurrency.get(currency) ?? emptySums();
      return {
        currency,
        outstanding: fixed(sums.outstanding, currency),
        late: fixed(sums.late, currency),
        periods: sums.periods,
        latePeriods: sums.latePeriods,
        buckets: AGEING_BUCKETS.map((bucket) => {
          const cell = sums.buckets.get(bucket);
          return {
            bucket,
            amount: fixed(cell?.amount ?? new D(0), currency),
            periods: cell?.periods ?? 0,
          };
        }),
      };
    }),
    topOwing: order.map((currency) => ({
      currency,
      rows: [...(byClient.get(currency)?.values() ?? [])]
        .sort(
          (a, b) =>
            b.late.comparedTo(a.late) ||
            b.outstanding.comparedTo(a.outstanding) ||
            (a.client.name ?? '').localeCompare(b.client.name ?? '') ||
            a.client.id.localeCompare(b.client.id),
        )
        .slice(0, maxOwing)
        .map((owing) => ({
          client: owing.client,
          outstanding: fixed(owing.outstanding, currency),
          late: fixed(owing.late, currency),
          oldestLateDueDate: owing.oldestLate,
          periods: owing.periods,
        })),
    })),
  };
}
