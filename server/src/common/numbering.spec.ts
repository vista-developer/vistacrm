import { formatNumber, periodOf } from './numbering';

const DEFAULT = { pattern: '{PREFIX}-{YYYY}-{SEQ}', prefix: 'QT', digits: 4 };
const FIRM = {
  pattern: '{PREFIX}/{YYYY}/{MM}/{SEQ}',
  prefix: 'VAT',
  digits: 1,
};

describe('formatNumber', () => {
  it('pads to the minimum digits and widens beyond them', () => {
    expect(formatNumber(DEFAULT, '2026-12-19', 1)).toBe('QT-2026-0001');
    expect(formatNumber(DEFAULT, '2026-12-19', 9999)).toBe('QT-2026-9999');
    expect(formatNumber(DEFAULT, '2026-12-19', 10000)).toBe('QT-2026-10000');
  });

  it('uses the prefix it is given', () => {
    expect(
      formatNumber({ ...DEFAULT, prefix: 'QUOTE' }, '2027-01-02', 12),
    ).toBe('QUOTE-2027-0012');
  });

  it('formats the firm numbers: prefix, year, month and an unpadded counter', () => {
    expect(formatNumber(FIRM, '2026-12-19', 204)).toBe('VAT/2026/12/204');
    expect(formatNumber(FIRM, '2027-01-05', 1)).toBe('VAT/2027/01/1');
  });

  it('knows the two digit year and works without a prefix token', () => {
    expect(
      formatNumber(
        { pattern: 'Q{YY}{MM}-{SEQ}', prefix: 'X', digits: 3 },
        '2026-03-01',
        7,
      ),
    ).toBe('Q2603-007');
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

  it('gives a month, or nothing, for the other reset periods', () => {
    const now = new Date('2026-12-15T10:00:00Z');
    expect(periodOf(now, 'Asia/Dubai', 'MONTH')).toBe('2026-12');
    expect(periodOf(now, 'Asia/Dubai', 'NEVER')).toBe('');
  });

  it('rolls the month over in company time', () => {
    expect(
      periodOf(new Date('2026-11-30T20:30:00Z'), 'Asia/Dubai', 'MONTH'),
    ).toBe('2026-12');
  });
});
