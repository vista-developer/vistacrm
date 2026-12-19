import { formatNumber, periodOf } from './quotation-number';

describe('formatNumber', () => {
  it('pads to four digits and widens after 9999', () => {
    expect(formatNumber('QT', '2026', 1)).toBe('QT-2026-0001');
    expect(formatNumber('QT', '2026', 9999)).toBe('QT-2026-9999');
    expect(formatNumber('QT', '2026', 10000)).toBe('QT-2026-10000');
  });

  it('uses the prefix it is given', () => {
    expect(formatNumber('QUOTE', '2027', 12)).toBe('QUOTE-2027-0012');
  });
});

describe('periodOf', () => {
  it('takes the year in company time', () => {
    // 31 December 23:30 in Dubai is still 2026, though UTC is 19:30.
    expect(periodOf(new Date('2026-12-31T19:30:00Z'), 'Asia/Dubai')).toBe(
      '2026',
    );
    // 00:30 on 1 January in Dubai is 20:30 on 31 December UTC.
    expect(periodOf(new Date('2026-12-31T20:30:00Z'), 'Asia/Dubai')).toBe(
      '2027',
    );
  });
});
