import { Prisma } from '../generated/prisma/client';
import {
  dueBucket,
  fitProblem,
  isOverdue,
  outstandingOf,
  periodsToGenerate,
  statusFromPaid,
} from './cycle-rules';

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);

describe('cycle rules', () => {
  it('derives the status from what was paid', () => {
    expect(statusFromPaid(D('0'), D('100'))).toBe('UNPAID');
    expect(statusFromPaid(D('40.10'), D('100'))).toBe('PARTIAL');
    expect(statusFromPaid(D('100'), D('100'))).toBe('PAID');
  });

  it('never lets outstanding go below zero and keeps decimals exact', () => {
    expect(outstandingOf(D('100'), D('120')).toString()).toBe('0');
    expect(outstandingOf(D('0.3'), D('0.1')).toString()).toBe('0.2');
  });

  it('is overdue only when unsettled and past due', () => {
    expect(isOverdue('UNPAID', '2026-01-01', '2026-01-02')).toBe(true);
    expect(isOverdue('PARTIAL', '2026-01-02', '2026-01-02')).toBe(false);
    expect(isOverdue('PAID', '2026-01-01', '2026-02-01')).toBe(false);
  });

  it('buckets by due day', () => {
    expect(dueBucket('2026-01-01', '2026-01-02')).toBe('OVERDUE');
    expect(dueBucket('2026-01-31', '2026-01-02')).toBe('NEXT_30_DAYS');
    expect(dueBucket('2026-03-01', '2026-01-02')).toBe('LATER');
  });

  const base = {
    interval: 'MONTHLY' as const,
    latestPeriodEnd: '2026-01-30',
    latestSequence: 1,
    endDate: null,
    today: '2026-01-25',
    leadDays: 7,
    cap: 12,
  };

  it('starts the next period the day after the last one ends', () => {
    const out = periodsToGenerate({
      ...base,
      latestPeriodEnd: '2026-01-30',
      today: '2026-01-20',
    });
    expect(out).toEqual([]);
    const next = periodsToGenerate({ ...base, latestPeriodEnd: '2026-01-27' });
    expect(next[0]).toMatchObject({ sequence: 2, periodStart: '2026-01-28' });
  });

  it('generates only inside the lead window and honours the cap', () => {
    const out = periodsToGenerate({
      ...base,
      latestPeriodEnd: '2025-06-30',
      today: '2026-01-25',
      cap: 3,
    });
    expect(out).toHaveLength(3);
    expect(out.map((p) => p.sequence)).toEqual([2, 3, 4]);
  });

  it('stops at the end date and never plans one-time work', () => {
    const capped = periodsToGenerate({
      ...base,
      latestPeriodEnd: '2025-12-31',
      endDate: '2026-01-15',
    });
    expect(capped.every((p) => p.periodStart <= '2026-01-15')).toBe(true);
    expect(periodsToGenerate({ ...base, interval: 'ONE_TIME' })).toEqual([]);
    expect(periodsToGenerate({ ...base, latestPeriodEnd: null })).toEqual([]);
  });

  it('checks that a payment fits a period', () => {
    const period = {
      currency: 'AED',
      amount: D('100'),
      paidAmount: D('40'),
      status: 'PARTIAL' as const,
    };
    expect(fitProblem(period, { currency: 'USD', amount: D('10') })).toBe(
      'CURRENCY',
    );
    expect(fitProblem(period, { currency: 'AED', amount: D('60.01') })).toBe(
      'AMOUNT',
    );
    expect(fitProblem(period, { currency: 'AED', amount: D('0') })).toBe(
      'AMOUNT',
    );
    expect(fitProblem(period, { currency: 'AED', amount: D('60') })).toBeNull();
    expect(
      fitProblem(
        { ...period, status: 'PAID' },
        { currency: 'AED', amount: D('1') },
      ),
    ).toBe('SETTLED');
  });
});
