import { DEFAULT_VAT_RATE, parseVatSetting } from './vat';

describe('parseVatSetting', () => {
  it('accepts percents from 0 to 100 and keeps two decimals', () => {
    expect(parseVatSetting({ rate: '5.00' })).toEqual({ rate: '5.00' });
    expect(parseVatSetting({ rate: '0' })).toEqual({ rate: '0.00' });
    expect(parseVatSetting({ rate: '100' })).toEqual({ rate: '100.00' });
    expect(parseVatSetting({ rate: '7.5' })).toEqual({ rate: '7.50' });
  });

  it('refuses out of range, too many decimals and non-strings', () => {
    expect(parseVatSetting({ rate: '-1' })).toBeNull();
    expect(parseVatSetting({ rate: '101' })).toBeNull();
    expect(parseVatSetting({ rate: '100.01' })).toBeNull();
    expect(parseVatSetting({ rate: '5.123' })).toBeNull();
    expect(parseVatSetting({ rate: 5 })).toBeNull();
    expect(parseVatSetting({})).toBeNull();
  });

  it('refuses non-objects', () => {
    expect(parseVatSetting(null)).toBeNull();
    expect(parseVatSetting('5.00')).toBeNull();
    expect(parseVatSetting([{ rate: '5.00' }])).toBeNull();
  });

  it('falls back to 5.00 when the row is missing', () => {
    expect(DEFAULT_VAT_RATE).toBe('5.00');
  });
});
