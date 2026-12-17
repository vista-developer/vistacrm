import { parseLocalDate, zonedToInstant } from './company-time';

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
