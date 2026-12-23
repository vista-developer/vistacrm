import { zonedToInstant } from '../common/company-time';
import { fireTimes } from './reminder-plan';

const ZONE = 'Asia/Dubai';
const WEEKEND = [6, 7];

function at(date: string, time = '09:00'): Date {
  const instant = zonedToInstant(date, time, ZONE);
  if (instant === null) throw new Error('bad test date');
  return instant;
}

function days(list: Date[]): string[] {
  return list.map((d) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(d),
  );
}

function rule(
  timing: 'DAYS_AT_TIME' | 'DAILY' | 'DAY_AT_TIME',
  extra: { offsetDays?: number | null; list?: number[] } = {},
): Parameters<typeof fireTimes>[0] {
  return {
    timing,
    offsetDays: extra.offsetDays ?? null,
    sendTime: '09:00',
    minutesBefore: null,
    offsetDaysList: extra.list ?? [],
  };
}

function due(date: string): Parameters<typeof fireTimes>[1] {
  return { dueAt: at(date, '00:00'), hasTime: false, timeZone: ZONE };
}

describe('fireTimes', () => {
  it('gives one time per listed day', () => {
    const out = fireTimes(
      rule('DAYS_AT_TIME', { list: [0, 3, 7] }),
      due('2026-12-22'),
      WEEKEND,
      { min: 0, max: 30 },
      'CLIENT',
    );
    expect(days(out)).toEqual(['2026-12-22', '2026-12-25', '2026-12-29']);
  });

  it('moves a client day on a day off to the next working day, once', () => {
    const out = fireTimes(
      rule('DAYS_AT_TIME', { list: [4, 5] }),
      due('2026-12-22'),
      WEEKEND,
      { min: 0, max: 30 },
      'CLIENT',
    );
    expect(days(out)).toEqual(['2026-12-28']);
  });

  it('drops a day that moves past day 30', () => {
    const out = fireTimes(
      rule('DAYS_AT_TIME', { list: [30] }),
      due('2026-12-24'),
      WEEKEND,
      { min: 0, max: 30 },
      'CLIENT',
    );
    expect(out).toEqual([]);
  });

  it('runs every working day in daily mode and stops at day 30', () => {
    const out = fireTimes(
      rule('DAILY', { offsetDays: 0 }),
      due('2026-12-22'),
      WEEKEND,
      { min: 0, max: 30 },
      'CLIENT',
    );
    const list = days(out);
    expect(list[0]).toBe('2026-12-22');
    expect(list).not.toContain('2026-12-26');
    expect(list).not.toContain('2026-12-27');
    expect(list[list.length - 1]).toBe('2027-01-21');
  });

  it('starts daily mode on the given day', () => {
    const out = fireTimes(
      rule('DAILY', { offsetDays: 5 }),
      due('2026-12-22'),
      WEEKEND,
      { min: 0, max: 30 },
      'CLIENT',
    );
    expect(days(out)[0]).toBe('2026-12-28');
  });

  it('ends staff daily-before mode on the due day', () => {
    const out = fireTimes(
      rule('DAILY', { offsetDays: -3 }),
      due('2026-12-22'),
      WEEKEND,
      { min: -30, max: 0 },
      'STAFF',
    );
    expect(days(out)).toEqual(['2026-12-21', '2026-12-22']);
  });

  it('gives a single time for DAY_AT_TIME', () => {
    const out = fireTimes(
      rule('DAY_AT_TIME', { offsetDays: 0 }),
      due('2026-12-22'),
      WEEKEND,
      null,
    );
    expect(out).toHaveLength(1);
  });
});
