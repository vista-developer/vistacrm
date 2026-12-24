import { Prisma } from '../generated/prisma/client';
import {
  monthKeys,
  moneyMonths,
  moneyTotals,
  type DayInvoiced,
} from './money-months';
import type { DayMoney } from './money-received';

const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

function paid(day: string, currency: string, amount: string, n = 1): DayMoney {
  return { day, currency, amount: D(amount), payments: n };
}

function invoice(
  day: string,
  currency: string,
  net: string,
  vat: string,
  n = 1,
): DayInvoiced {
  return { day, currency, net: D(net), vat: D(vat), invoices: n };
}

describe('monthKeys', () => {
  it('gives 12 keys, oldest first, ending with the month of the last day', () => {
    const keys = monthKeys('2026-12-23', 12);
    expect(keys).toHaveLength(12);
    expect(keys[0]).toBe('2026-01');
    expect(keys[11]).toBe('2026-12');
  });

  it('crosses a year boundary', () => {
    expect(monthKeys('2027-02-10', 12)).toEqual([
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
  });
});

describe('moneyMonths', () => {
  it('keeps empty months and fills one cell per currency in each', () => {
    const { currencies, months } = moneyMonths(
      '2026-12-23',
      12,
      [paid('2026-03-05', 'AED', '100.00'), paid('2026-12-01', 'USD', '9.50')],
      [],
      'AED',
    );
    expect(currencies).toEqual(['AED', 'USD']);
    expect(months).toHaveLength(12);
    const empty = months.find((month) => month.month === '2026-06');
    expect(empty?.byCurrency).toEqual([
      {
        currency: 'AED',
        received: '0.00',
        payments: 0,
        invoicedNet: '0.00',
        invoicedVat: '0.00',
        invoicedTotal: '0.00',
        invoices: 0,
      },
      {
        currency: 'USD',
        received: '0.00',
        payments: 0,
        invoicedNet: '0.00',
        invoicedVat: '0.00',
        invoicedTotal: '0.00',
        invoices: 0,
      },
    ]);
  });

  it('merges payments and tax invoices per month and currency', () => {
    const { months } = moneyMonths(
      '2026-12-23',
      12,
      [
        paid('2026-12-01', 'AED', '100.10'),
        paid('2026-12-31', 'AED', '0.20', 2),
      ],
      [
        invoice('2026-12-05', 'AED', '80.00', '4.00'),
        invoice('2026-12-06', 'AED', '20.05', '1.00'),
      ],
      'AED',
    );
    const december = months[11]?.byCurrency[0];
    expect(december).toEqual({
      currency: 'AED',
      received: '100.30',
      payments: 3,
      invoicedNet: '100.05',
      invoicedVat: '5.00',
      invoicedTotal: '105.05',
      invoices: 2,
    });
  });

  it('puts a payment of the last day of a month in that month, from the stored date', () => {
    const { months } = moneyMonths(
      '2026-12-23',
      12,
      [paid('2026-11-30', 'AED', '1.00'), paid('2026-12-01', 'AED', '2.00')],
      [],
      'AED',
    );
    expect(months[10]?.byCurrency[0]?.received).toBe('1.00');
    expect(months[11]?.byCurrency[0]?.received).toBe('2.00');
  });

  it('never adds across currencies and ignores rows outside the window', () => {
    const { months, currencies } = moneyMonths(
      '2026-12-23',
      12,
      [
        paid('2026-12-02', 'AED', '10.00'),
        paid('2026-12-02', 'USD', '10.00'),
        paid('2025-12-31', 'EUR', '999.00'),
      ],
      [],
      'USD',
    );
    expect(currencies).toEqual(['USD', 'AED']);
    expect(months[11]?.byCurrency.map((cell) => cell.received)).toEqual([
      '10.00',
      '10.00',
    ]);
  });

  it('has no currencies and 12 empty months when nothing happened', () => {
    const result = moneyMonths('2026-12-23', 12, [], [], 'AED');
    expect(result.currencies).toEqual([]);
    expect(result.months).toHaveLength(12);
    expect(result.months.every((month) => month.byCurrency.length === 0)).toBe(
      true,
    );
  });
});

describe('moneyTotals', () => {
  const { months } = moneyMonths(
    '2026-12-23',
    12,
    [
      paid('2026-01-10', 'AED', '1000.00'),
      paid('2026-06-10', 'AED', '500.00'),
      paid('2026-07-10', 'AED', '10.50'),
      paid('2026-12-01', 'AED', '2.25'),
      paid('2026-03-01', 'USD', '7.00'),
    ],
    [
      invoice('2026-02-01', 'AED', '100.00', '5.00'),
      invoice('2026-09-01', 'AED', '20.00', '1.00'),
      invoice('2026-12-02', 'AED', '30.00', '1.50'),
    ],
    'AED',
  );
  const totals = moneyTotals(months);

  it('has a 6 and a 12 month entry', () => {
    expect(totals.map((t) => t.months)).toEqual([6, 12]);
  });

  it('sums all 12 buckets per currency, invoiced as net plus VAT', () => {
    expect(totals[1]?.byCurrency).toEqual([
      { currency: 'AED', received: '1512.75', invoiced: '157.50' },
      { currency: 'USD', received: '7.00', invoiced: '0.00' },
    ]);
  });

  it('ignores months 7 to 12 back in the 6 month total and leaves out empty currencies', () => {
    // Last 6 months are 2026-07 to 2026-12.
    expect(totals[0]?.byCurrency).toEqual([
      { currency: 'AED', received: '12.75', invoiced: '52.50' },
    ]);
  });

  it('is equal to the sum of the shown buckets', () => {
    const sum = months
      .slice(-6)
      .flatMap((m) => m.byCurrency)
      .filter((c) => c.currency === 'AED')
      .reduce((acc, c) => acc.plus(c.received), new Prisma.Decimal(0));
    expect(totals[0]?.byCurrency[0]?.received).toBe(sum.toFixed(2));
  });
});
