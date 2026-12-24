import {
  dashboardDays,
  funnelWindow,
  deskRange,
  moneyWindow,
  rankWindow,
} from './dashboard-days';

describe('dashboardDays', () => {
  it('uses the company day, not the server day', () => {
    // 21:30 UTC on 31 December is already 1 January 01:30 in Dubai.
    const days = dashboardDays(new Date('2026-12-31T21:30:00Z'), 'Asia/Dubai');
    expect(days).toEqual({
      today: '2027-01-01',
      monthStart: '2027-01-01',
      lastMonthStart: '2026-12-01',
      lastMonthEnd: '2026-12-31',
      lastMonthSameDay: '2026-12-01',
    });
  });

  it('works out last month across a year and a short month', () => {
    expect(dashboardDays(new Date('2026-03-15T08:00:00Z'), 'UTC')).toEqual({
      today: '2026-03-15',
      monthStart: '2026-03-01',
      lastMonthStart: '2026-02-01',
      lastMonthEnd: '2026-02-28',
      lastMonthSameDay: '2026-02-15',
    });
    expect(dashboardDays(new Date('2027-01-05T08:00:00Z'), 'UTC')).toEqual({
      today: '2027-01-05',
      monthStart: '2027-01-01',
      lastMonthStart: '2026-12-01',
      lastMonthEnd: '2026-12-31',
      lastMonthSameDay: '2026-12-05',
    });
  });

  describe('lastMonthSameDay', () => {
    const sameDay = (iso: string): string =>
      dashboardDays(new Date(`${iso}T08:00:00Z`), 'UTC').lastMonthSameDay;

    it("is last month's last day when it is shorter (31 Mar gives 28 Feb, or 29 in a leap year)", () => {
      expect(sameDay('2026-03-31')).toBe('2026-02-28');
      expect(sameDay('2028-03-31')).toBe('2028-02-29');
    });

    it('stops at the end of a 30-day month', () => {
      expect(sameDay('2026-12-31')).toBe('2026-11-30');
      expect(sameDay('2026-01-30')).toBe('2025-12-30');
    });

    it('is the 1st of last month on the 1st', () => {
      expect(sameDay('2026-06-01')).toBe('2026-05-01');
    });
  });
});

describe('moneyWindow', () => {
  it('starts on the first of the month 11 months back', () => {
    expect(moneyWindow('2026-12-23')).toEqual({
      from: '2026-01-01',
      to: '2026-12-23',
    });
  });

  it('crosses a year boundary', () => {
    expect(moneyWindow('2027-03-02')).toEqual({
      from: '2026-04-01',
      to: '2027-03-02',
    });
    expect(moneyWindow('2027-01-31')).toEqual({
      from: '2026-02-01',
      to: '2027-01-31',
    });
  });
});

describe('funnelWindow', () => {
  const at = (iso: string, zone = 'Asia/Dubai') =>
    dashboardDays(new Date(iso), zone);

  it('works out the three fixed periods in Dubai on 1 January', () => {
    // 21:00 UTC on 31 December is 1 January in Dubai.
    const days = at('2026-12-31T21:00:00Z');
    expect(funnelWindow('THIS_MONTH', days)).toEqual({
      from: '2027-01-01',
      to: '2027-01-01',
    });
    expect(funnelWindow('LAST_MONTH', days)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(funnelWindow('LAST_3_MONTHS', days)).toEqual({
      from: '2026-11-01',
      to: '2027-01-01',
    });
  });

  it('works out the three fixed periods on 31 March', () => {
    const days = at('2026-03-31T08:00:00Z');
    expect(funnelWindow('THIS_MONTH', days)).toEqual({
      from: '2026-03-01',
      to: '2026-03-31',
    });
    expect(funnelWindow('LAST_MONTH', days)).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(funnelWindow('LAST_3_MONTHS', days)).toEqual({
      from: '2026-01-01',
      to: '2026-03-31',
    });
  });
});

describe('deskRange', () => {
  it('is company today when no date is given', () => {
    expect(deskRange({}, '2027-01-01')).toEqual({
      from: '2027-01-01',
      to: '2027-01-01',
    });
  });

  it('keeps a checked range', () => {
    expect(deskRange({ from: '2026-12-01', to: '2026-12-31' }, 'x')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('refuses one date alone, a backwards range, an impossible date and over a year', () => {
    expect(() => deskRange({ from: '2026-12-01' }, 'x')).toThrow();
    expect(() => deskRange({ to: '2026-12-01' }, 'x')).toThrow();
    expect(() =>
      deskRange({ from: '2026-12-02', to: '2026-12-01' }, 'x'),
    ).toThrow();
    expect(() =>
      deskRange({ from: '2026-02-30', to: '2026-03-01' }, 'x'),
    ).toThrow();
    expect(() =>
      deskRange({ from: '2025-01-01', to: '2026-12-31' }, 'x'),
    ).toThrow();
  });
});

describe('rankWindow', () => {
  it('starts the quarter on its first day and compares with the last quarter to the same day', () => {
    expect(rankWindow('THIS_QUARTER', '2026-05-31')).toEqual({
      from: '2026-04-01',
      to: '2026-05-31',
      previousFrom: '2026-01-01',
      // 28 February: the same day of the month three months back, clamped.
      previousTo: '2026-02-28',
    });
  });

  it('handles the quarter edges', () => {
    expect(rankWindow('THIS_QUARTER', '2026-04-01')).toMatchObject({
      from: '2026-04-01',
      previousFrom: '2026-01-01',
      previousTo: '2026-01-01',
    });
    expect(rankWindow('THIS_QUARTER', '2026-03-31')).toMatchObject({
      from: '2026-01-01',
      previousFrom: '2025-10-01',
      previousTo: '2025-12-31',
    });
    expect(rankWindow('THIS_QUARTER', '2026-12-31')).toMatchObject({
      from: '2026-10-01',
      previousFrom: '2026-07-01',
      previousTo: '2026-09-30',
    });
    expect(rankWindow('THIS_QUARTER', '2026-01-15')).toMatchObject({
      previousFrom: '2025-10-01',
      previousTo: '2025-10-15',
    });
  });

  it('compares this year with last year to the same day', () => {
    expect(rankWindow('THIS_YEAR', '2026-12-24')).toEqual({
      from: '2026-01-01',
      to: '2026-12-24',
      previousFrom: '2025-01-01',
      previousTo: '2025-12-24',
    });
    // 29 February of a leap year has no twin the year before.
    expect(rankWindow('THIS_YEAR', '2028-02-29').previousTo).toBe('2027-02-28');
  });

  it('uses the company day in Dubai', () => {
    // 21:00 UTC on 31 March is already 1 April in Dubai: a new quarter.
    const today = dashboardDays(
      new Date('2026-03-31T21:00:00Z'),
      'Asia/Dubai',
    ).today;
    expect(rankWindow('THIS_QUARTER', today)).toMatchObject({
      from: '2026-04-01',
      to: '2026-04-01',
    });
  });
});
