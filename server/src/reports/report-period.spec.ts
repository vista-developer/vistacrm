import { BadRequestException } from '@nestjs/common';
import {
  monthSpan,
  periodDays,
  previousWindow,
  reportPeriod,
} from './report-period';

function fieldOf(action: () => unknown): { field: string; message: string } {
  try {
    action();
  } catch (error) {
    if (error instanceof BadRequestException) {
      const body = error.getResponse() as {
        message: string;
        fieldErrors: Record<string, string[]>;
      };
      return {
        field: Object.keys(body.fieldErrors)[0] ?? '',
        message: body.message,
      };
    }
  }
  return { field: '', message: '' };
}

describe('reportPeriod', () => {
  it('allows 366 days, both days counted, and refuses 367', () => {
    expect(reportPeriod({ from: '2026-01-01', to: '2027-01-01' })).toEqual({
      from: '2026-01-01',
      to: '2027-01-01',
    });
    expect(
      fieldOf(() => reportPeriod({ from: '2026-01-01', to: '2027-01-02' })),
    ).toEqual({ field: 'to', message: 'Choose a period of up to one year' });
  });

  it('allows a leap year of 366 days', () => {
    expect(() =>
      reportPeriod({ from: '2028-01-01', to: '2028-12-31' }),
    ).not.toThrow();
  });

  it('allows one day', () => {
    expect(reportPeriod({ from: '2026-12-24', to: '2026-12-24' }).to).toBe(
      '2026-12-24',
    );
  });

  it('refuses to before from, on to', () => {
    expect(
      fieldOf(() => reportPeriod({ from: '2026-12-10', to: '2026-12-09' })),
    ).toEqual({
      field: 'to',
      message: 'Choose a date on or after the first date',
    });
  });

  it('refuses a date that is not real, on its own field', () => {
    expect(
      fieldOf(() => reportPeriod({ from: '2026-02-30', to: '2026-03-01' })),
    ).toEqual({ field: 'from', message: 'Enter a valid date' });
    expect(
      fieldOf(() => reportPeriod({ from: '2026-02-01', to: '2026-13-01' })),
    ).toEqual({ field: 'to', message: 'Enter a valid date' });
  });
});

describe('monthSpan', () => {
  it('counts the months a period touches', () => {
    expect(monthSpan('2026-12-24', '2026-12-31')).toBe(1);
    expect(monthSpan('2026-12-31', '2027-01-01')).toBe(2);
    expect(monthSpan('2026-01-01', '2026-12-31')).toBe(12);
  });

  it('counts across a year end', () => {
    expect(monthSpan('2026-11-15', '2027-02-02')).toBe(4);
  });
});

describe('previousWindow', () => {
  it('is the same number of days just before', () => {
    expect(previousWindow('2026-12-01', '2026-12-10')).toEqual({
      previousFrom: '2026-11-21',
      previousTo: '2026-11-30',
    });
    expect(periodDays('2026-11-21', '2026-11-30')).toBe(10);
  });

  it('keeps the length over a leap day', () => {
    const { previousFrom, previousTo } = previousWindow(
      '2028-03-01',
      '2028-03-10',
    );
    expect(previousTo).toBe('2028-02-29');
    expect(previousFrom).toBe('2028-02-20');
    expect(periodDays(previousFrom, previousTo)).toBe(10);
  });

  it('of one day is the day before', () => {
    expect(previousWindow('2026-12-24', '2026-12-24')).toEqual({
      previousFrom: '2026-12-23',
      previousTo: '2026-12-23',
    });
  });
});
