import {
  addLocalDays,
  companyClock,
  companyWallClock,
  companyDay,
  isoWeekday,
  parseLocalDate,
  zonedToInstant,
} from './company-time';

describe('zonedToInstant', () => {
  it('reads Dubai time, which has no daylight saving', () => {
    expect(
      zonedToInstant('2026-12-16', '15:00', 'Asia/Dubai')?.toISOString(),
    ).toBe('2026-12-16T11:00:00.000Z');
    expect(
      zonedToInstant('2026-07-01', '00:00', 'Asia/Dubai')?.toISOString(),
    ).toBe('2026-06-30T20:00:00.000Z');
  });

  it('uses each side of a daylight saving change', () => {
    expect(
      zonedToInstant('2026-03-07', '12:00', 'America/New_York')?.toISOString(),
    ).toBe('2026-03-07T17:00:00.000Z');
    expect(
      zonedToInstant('2026-03-09', '12:00', 'America/New_York')?.toISOString(),
    ).toBe('2026-03-09T16:00:00.000Z');
  });

  it('moves a skipped clock time forward', () => {
    // 02:30 does not exist on 8 March 2026 in New York.
    expect(
      zonedToInstant('2026-03-08', '02:30', 'America/New_York')?.toISOString(),
    ).toBe('2026-03-08T07:30:00.000Z');
    // The hour after it is untouched.
    expect(
      zonedToInstant('2026-03-08', '03:30', 'America/New_York')?.toISOString(),
    ).toBe('2026-03-08T07:30:00.000Z');
  });

  it('uses the first of a repeated clock time', () => {
    // 01:30 happens twice on 1 November 2026 in New York.
    expect(
      zonedToInstant('2026-11-01', '01:30', 'America/New_York')?.toISOString(),
    ).toBe('2026-11-01T05:30:00.000Z');
    expect(
      zonedToInstant('2026-11-01', '02:30', 'America/New_York')?.toISOString(),
    ).toBe('2026-11-01T07:30:00.000Z');
  });

  it('refuses an impossible date or time', () => {
    expect(zonedToInstant('2026-02-30', '10:00', 'Asia/Dubai')).toBeNull();
    expect(zonedToInstant('2026-13-01', '10:00', 'Asia/Dubai')).toBeNull();
    expect(zonedToInstant('2026-12-01', '24:00', 'Asia/Dubai')).toBeNull();
    expect(zonedToInstant('2026-12-01', '10:60', 'Asia/Dubai')).toBeNull();
    expect(zonedToInstant('12/01/2026', '10:00', 'Asia/Dubai')).toBeNull();
  });
});

describe('parseLocalDate', () => {
  it('accepts real dates only, leap days included', () => {
    expect(parseLocalDate('2028-02-29')).toEqual({
      year: 2028,
      month: 2,
      day: 29,
    });
    expect(parseLocalDate('2027-02-29')).toBeNull();
    expect(parseLocalDate('2026-04-31')).toBeNull();
  });
});

describe('companyDay and the calendar helpers', () => {
  it('names the company day of an instant', () => {
    // 21:00 UTC on 17 Dec is already 18 Dec in Dubai.
    expect(companyDay(new Date('2026-12-17T21:00:00.000Z'), 'Asia/Dubai')).toBe(
      '2026-12-18',
    );
    expect(companyDay(new Date('2026-12-17T19:59:59.000Z'), 'Asia/Dubai')).toBe(
      '2026-12-17',
    );
    expect(
      companyDay(new Date('2026-03-08T04:30:00.000Z'), 'America/New_York'),
    ).toBe('2026-03-07');
    expect(
      companyDay(new Date('2026-03-08T05:00:00.000Z'), 'America/New_York'),
    ).toBe('2026-03-08');
  });

  it('reads the wall clock', () => {
    expect(
      companyClock(new Date('2026-12-17T21:05:30.000Z'), 'Asia/Dubai'),
    ).toBe('01:05');
  });

  it('adds days across months and years and finds the ISO weekday', () => {
    expect(addLocalDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addLocalDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addLocalDays('2026-12-17', -17)).toBe('2026-11-30');
    expect(isoWeekday('2026-12-19')).toBe(6);
    expect(isoWeekday('2026-12-20')).toBe(7);
    expect(isoWeekday('2026-12-21')).toBe(1);
  });

  it('refuses an impossible calendar date', () => {
    expect(() => addLocalDays('2026-02-30', 1)).toThrow(RangeError);
  });
});

describe('companyWallClock', () => {
  it('reads Dubai time, which has no daylight saving', () => {
    const wall = companyWallClock(
      new Date('2026-12-24T20:30:00Z'),
      'Asia/Dubai',
    );
    expect(wall.toISOString()).toBe('2026-12-25T00:30:00.000Z');
  });

  it('follows a clock change in London', () => {
    // 2026-03-29 01:00 UTC is when British summer time starts.
    expect(
      companyWallClock(
        new Date('2026-03-29T00:59:00Z'),
        'Europe/London',
      ).toISOString(),
    ).toBe('2026-03-29T00:59:00.000Z');
    expect(
      companyWallClock(
        new Date('2026-03-29T01:00:00Z'),
        'Europe/London',
      ).toISOString(),
    ).toBe('2026-03-29T02:00:00.000Z');
    // 2026-10-25 01:00 UTC is when it ends.
    expect(
      companyWallClock(
        new Date('2026-10-25T00:30:00Z'),
        'Europe/London',
      ).toISOString(),
    ).toBe('2026-10-25T01:30:00.000Z');
    expect(
      companyWallClock(
        new Date('2026-10-25T01:30:00Z'),
        'Europe/London',
      ).toISOString(),
    ).toBe('2026-10-25T01:30:00.000Z');
  });
});
