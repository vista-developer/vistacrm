import { Prisma } from '../generated/prisma/client';
import {
  changePercent,
  currencyOrder,
  moneyReceivedLines,
  type DayMoney,
} from './money-received';

const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

const window = {
  today: '2026-12-23',
  monthStart: '2026-12-01',
  lastMonthStart: '2026-11-01',
  lastMonthSameDay: '2026-11-23',
};

function day(
  dayOf: string,
  currency: string,
  amount: string,
  payments = 1,
): DayMoney {
  return { day: dayOf, currency, amount: D(amount), payments };
}

describe('moneyReceivedLines', () => {
  it('splits by the stored date string into this month so far and last month to date', () => {
    const lines = moneyReceivedLines(
      [
        day('2026-12-01', 'AED', '100.00'),
        day('2026-12-23', 'AED', '50.50', 2),
        day('2026-11-01', 'AED', '120.00'),
        day('2026-11-23', 'AED', '30.00'),
        // After the same day last month: not part of the comparison.
        day('2026-11-24', 'AED', '999.00'),
        // Before last month, and after today: ignored.
        day('2026-10-31', 'AED', '777.00'),
        day('2026-12-24', 'AED', '555.00'),
      ],
      window,
      'AED',
    );
    expect(lines).toEqual([
      {
        currency: 'AED',
        thisMonth: '150.50',
        payments: 3,
        lastMonthToDate: '150.00',
        changePercent: 0,
      },
    ]);
  });

  it('keeps currencies apart, company currency first then A to Z', () => {
    const lines = moneyReceivedLines(
      [
        day('2026-12-02', 'USD', '10.00'),
        day('2026-12-02', 'EUR', '5.00'),
        day('2026-12-02', 'AED', '1.00'),
      ],
      window,
      'USD',
    );
    expect(lines.map((line) => [line.currency, line.thisMonth])).toEqual([
      ['USD', '10.00'],
      ['AED', '1.00'],
      ['EUR', '5.00'],
    ]);
  });

  it('shows a currency that only had money last month, with 0 payments', () => {
    const [line] = moneyReceivedLines(
      [day('2026-11-05', 'AED', '200.00')],
      window,
      'AED',
    );
    expect(line).toEqual({
      currency: 'AED',
      thisMonth: '0.00',
      payments: 0,
      lastMonthToDate: '200.00',
      changePercent: -100,
    });
  });

  it('has no line when there is no money in either window', () => {
    expect(moneyReceivedLines([], window, 'AED')).toEqual([]);
  });

  it('uses the currency decimals', () => {
    const [line] = moneyReceivedLines(
      [day('2026-12-02', 'JPY', '1500')],
      window,
      'AED',
    );
    expect(line?.thisMonth).toBe('1500');
  });
});

describe('changePercent', () => {
  it('rounds half up to a whole number', () => {
    expect(changePercent(D('112.50'), D('100'))).toBe(13); // 12.5
    expect(changePercent(D('100.5'), D('100'))).toBe(1); // 0.5
    expect(changePercent(D('110'), D('300'))).toBe(-63); // -63.33
  });

  it('rounds a negative half away from zero (half up on the magnitude)', () => {
    // -12.5 -> -13 under ROUND_HALF_UP (away from zero on a tie).
    expect(changePercent(D('87.5'), D('100'))).toBe(-13);
  });

  it('is null when last month to date is 0', () => {
    expect(changePercent(D('10'), D('0.00'))).toBeNull();
  });
});

describe('currencyOrder', () => {
  it('puts the company currency first and removes repeats', () => {
    expect(currencyOrder(['EUR', 'AED', 'USD', 'AED'], 'USD')).toEqual([
      'USD',
      'AED',
      'EUR',
    ]);
  });
});
