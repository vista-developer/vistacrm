import {
  ibanEnd,
  ibanValid,
  normalizeIban,
  parseCompanyBank,
  swiftValid,
} from './company-bank';
import {
  DEFAULT_PROFORMA_SETTINGS,
  parseProformaSettings,
} from './proforma-settings';

describe('IBAN', () => {
  it('accepts a real IBAN after normalising and rejects a wrong check digit', () => {
    expect(ibanValid(normalizeIban('ae07 0331 2345 6789 0123 456'))).toBe(true);
    expect(ibanValid(normalizeIban('GB82 WEST 1234 5698 7654 32'))).toBe(true);
    expect(ibanValid(normalizeIban('GB83 WEST 1234 5698 7654 32'))).toBe(false);
    expect(ibanValid('AE07')).toBe(false);
  });

  it('shows only the last four characters', () => {
    expect(ibanEnd('AE070331234567890123456')).toBe('3456');
  });

  it('checks the SWIFT length', () => {
    expect(swiftValid('NBADAEAA')).toBe(true);
    expect(swiftValid('NBADAEAAXXX')).toBe(true);
    expect(swiftValid('NBAD')).toBe(false);
  });

  it('refuses a stored bank block that is not valid', () => {
    expect(
      parseCompanyBank({
        accountName: 'A',
        bankName: 'B',
        iban: 'AE070331234567890123456',
        swift: null,
      }),
    ).not.toBeNull();
    expect(
      parseCompanyBank({
        accountName: 'A',
        bankName: 'B',
        iban: 'bad',
        swift: null,
      }),
    ).toBeNull();
    expect(parseCompanyBank('x')).toBeNull();
  });
});

describe('proforma settings', () => {
  it('reads its own defaults back', () => {
    expect(parseProformaSettings({ ...DEFAULT_PROFORMA_SETTINGS })).toEqual(
      DEFAULT_PROFORMA_SETTINGS,
    );
  });

  it('refuses a pattern without a sequence and a bad due-days value', () => {
    expect(
      parseProformaSettings({
        ...DEFAULT_PROFORMA_SETTINGS,
        numberPattern: '{PREFIX}',
      }),
    ).toBeNull();
    expect(
      parseProformaSettings({ ...DEFAULT_PROFORMA_SETTINGS, dueDays: 9999 }),
    ).toBeNull();
  });
});
