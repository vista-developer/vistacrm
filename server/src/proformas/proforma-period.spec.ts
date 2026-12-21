import {
  dayAfter,
  periodEndOf,
  periodsOverlap,
  periodText,
} from './proforma-period';

describe('periodEndOf', () => {
  it('ends a month on its last day', () => {
    expect(periodEndOf('2027-01-01', 'MONTHLY')).toBe('2027-01-31');
    expect(periodEndOf('2027-04-01', 'MONTHLY')).toBe('2027-04-30');
  });

  it('moves a short month back to its last day, minus one', () => {
    expect(periodEndOf('2027-01-31', 'MONTHLY')).toBe('2027-02-27');
    expect(periodEndOf('2028-01-31', 'MONTHLY')).toBe('2028-02-28');
  });

  it('handles 29 February', () => {
    expect(periodEndOf('2028-02-29', 'MONTHLY')).toBe('2028-03-28');
    expect(periodEndOf('2028-02-29', 'YEARLY')).toBe('2029-02-27');
  });

  it('ends a quarter and a year', () => {
    expect(periodEndOf('2027-01-01', 'QUARTERLY')).toBe('2027-03-31');
    expect(periodEndOf('2027-11-15', 'QUARTERLY')).toBe('2028-02-14');
    expect(periodEndOf('2027-01-01', 'YEARLY')).toBe('2027-12-31');
  });

  it('crosses a year change', () => {
    expect(periodEndOf('2026-12-01', 'MONTHLY')).toBe('2026-12-31');
    expect(periodEndOf('2026-12-15', 'MONTHLY')).toBe('2027-01-14');
  });

  it('has no period for one-time work or a bad date', () => {
    expect(periodEndOf('2027-01-01', 'ONE_TIME')).toBeNull();
    expect(periodEndOf('2027-02-30', 'MONTHLY')).toBeNull();
  });
});

describe('periodsOverlap and dayAfter', () => {
  it('detects any shared day', () => {
    const a = { start: '2027-01-01', end: '2027-01-31' };
    expect(periodsOverlap(a, { start: '2027-01-31', end: '2027-02-27' })).toBe(
      true,
    );
    expect(periodsOverlap(a, { start: '2027-02-01', end: '2027-02-28' })).toBe(
      false,
    );
  });

  it('gives the next day across month and year ends', () => {
    expect(dayAfter('2027-01-31')).toBe('2027-02-01');
    expect(dayAfter('2026-12-31')).toBe('2027-01-01');
  });
});

describe('periodText', () => {
  it('names the first period by interval and dates a later one', () => {
    const none = { periodStart: null, periodEnd: null };
    expect(
      periodText({
        purpose: 'FIRST_PAYMENT',
        billingInterval: 'MONTHLY',
        ...none,
      }),
    ).toBe('First month');
    expect(
      periodText({
        purpose: 'FIRST_PAYMENT',
        billingInterval: 'ONE_TIME',
        ...none,
      }),
    ).toBeNull();
    expect(
      periodText({
        purpose: 'LATER_PERIOD',
        billingInterval: 'MONTHLY',
        periodStart: '2027-01-01',
        periodEnd: '2027-01-31',
      }),
    ).toContain(' to ');
  });
});
