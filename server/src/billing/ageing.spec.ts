import { addLocalDays } from '../common/company-time';
import { AGEING_BUCKETS, type AgeingBucket } from '../common/constants';
import { Prisma } from '../generated/prisma/client';
import { foldAgeing, type AgeingRow } from './ageing';
import { ageingBucket, ageingRange } from './cycle-rules';

const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);
const TODAY = '2026-12-24';
const late = (days: number): string => addLocalDays(TODAY, -days);

function row(over: Partial<AgeingRow> & { dueDate: string }): AgeingRow {
  return {
    currency: 'AED',
    amount: D('100.00'),
    paidAmount: D('0.00'),
    client: { id: 'c1', name: 'Acme' },
    ...over,
  };
}

describe('ageingBucket', () => {
  it.each([
    [0, 'NOT_DUE'],
    [-1, 'NOT_DUE'],
    [1, 'LATE_1_30'],
    [30, 'LATE_1_30'],
    [31, 'LATE_31_60'],
    [60, 'LATE_31_60'],
    [61, 'LATE_61_90'],
    [90, 'LATE_61_90'],
    [91, 'LATE_OVER_90'],
    [400, 'LATE_OVER_90'],
  ])('a period %i days late is %s', (days, bucket) => {
    expect(ageingBucket(late(days), TODAY)).toBe(bucket);
  });
});

describe('ageingRange', () => {
  function inRange(
    range: ReturnType<typeof ageingRange>,
    day: string,
  ): boolean {
    return (
      (range.gte === undefined || day >= range.gte) &&
      (range.lte === undefined || day <= range.lte) &&
      (range.lt === undefined || day < range.lt)
    );
  }

  it('selects exactly the days ageingBucket puts in each bucket (120 days each way)', () => {
    for (let offset = -120; offset <= 120; offset += 1) {
      const day = addLocalDays(TODAY, -offset);
      const owner = ageingBucket(day, TODAY);
      for (const bucket of AGEING_BUCKETS) {
        expect(inRange(ageingRange(bucket, TODAY), day)).toBe(owner === bucket);
      }
    }
  });
});

describe('foldAgeing', () => {
  it('puts what is left into the buckets, a partial period counting what remains', () => {
    const result = foldAgeing(
      [
        row({ dueDate: TODAY }),
        row({ dueDate: late(1), paidAmount: D('40.00') }),
        row({ dueDate: late(45) }),
        row({ dueDate: late(120), amount: D('250.50') }),
      ],
      TODAY,
      'AED',
      20,
    );
    const aed = result.byCurrency[0];
    expect(aed?.buckets).toEqual([
      { bucket: 'NOT_DUE', amount: '100.00', periods: 1 },
      { bucket: 'LATE_1_30', amount: '60.00', periods: 1 },
      { bucket: 'LATE_31_60', amount: '100.00', periods: 1 },
      { bucket: 'LATE_61_90', amount: '0.00', periods: 0 },
      { bucket: 'LATE_OVER_90', amount: '250.50', periods: 1 },
    ]);
    expect(aed?.outstanding).toBe('510.50');
    expect(aed?.periods).toBe(4);
  });

  it('adds the four late buckets into late, as the summary overdue does', () => {
    const result = foldAgeing(
      [
        row({ dueDate: TODAY }),
        row({ dueDate: late(2) }),
        row({ dueDate: late(70), amount: D('0.10') }),
        row({ dueDate: late(95), amount: D('0.20') }),
      ],
      TODAY,
      'AED',
      20,
    );
    const aed = result.byCurrency[0];
    expect(aed?.late).toBe('100.30');
    expect(aed?.latePeriods).toBe(3);
    const sum = (aed?.buckets ?? [])
      .filter((bucket) => bucket.bucket !== 'NOT_DUE')
      .reduce((total, bucket) => total.plus(D(bucket.amount)), D('0'));
    expect(sum.toFixed(2)).toBe(aed?.late);
  });

  it('keeps currencies apart, the company currency first', () => {
    const result = foldAgeing(
      [
        row({ currency: 'USD', dueDate: late(3) }),
        row({ currency: 'AED', dueDate: late(3) }),
        row({ currency: 'EUR', dueDate: TODAY }),
      ],
      TODAY,
      'AED',
      20,
    );
    expect(result.byCurrency.map((line) => line.currency)).toEqual([
      'AED',
      'EUR',
      'USD',
    ]);
    expect(result.byCurrency[0]?.outstanding).toBe('100.00');
  });

  it('always gives all five buckets, zeros included', () => {
    const result = foldAgeing([row({ dueDate: late(5) })], TODAY, 'AED', 20);
    expect(
      result.byCurrency[0]?.buckets.map((bucket) => bucket.bucket),
    ).toEqual([...AGEING_BUCKETS] as AgeingBucket[]);
  });

  it('ranks who owes most: late first, then still to pay, then name; capped', () => {
    const rows = [
      row({
        dueDate: late(10),
        client: { id: 'a', name: 'Alpha' },
        amount: D('50.00'),
      }),
      row({
        dueDate: late(40),
        client: { id: 'b', name: 'Beta' },
        amount: D('50.00'),
      }),
      row({
        dueDate: TODAY,
        client: { id: 'b', name: 'Beta' },
        amount: D('500.00'),
      }),
      row({
        dueDate: late(3),
        client: { id: 'c', name: 'Charlie' },
        amount: D('80.00'),
      }),
      row({
        dueDate: TODAY,
        client: { id: 'd', name: 'Delta' },
        amount: D('900.00'),
      }),
    ];
    const result = foldAgeing(rows, TODAY, 'AED', 3);
    const top = result.topOwing[0]?.rows ?? [];
    expect(top.map((owing) => owing.client.name)).toEqual([
      'Charlie',
      'Beta',
      'Alpha',
    ]);
    expect(top[1]).toEqual({
      client: { id: 'b', name: 'Beta' },
      outstanding: '550.00',
      late: '50.00',
      oldestLateDueDate: late(40),
      periods: 2,
    });
    const delta = foldAgeing(rows, TODAY, 'AED', 20).topOwing[0]?.rows.at(-1);
    expect(delta?.late).toBe('0.00');
    expect(delta?.oldestLateDueDate).toBeNull();
  });

  it('is empty with no open periods', () => {
    expect(foldAgeing([], TODAY, 'AED', 20)).toEqual({
      byCurrency: [],
      topOwing: [],
    });
  });
});
