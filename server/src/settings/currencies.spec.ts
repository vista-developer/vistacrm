import {
  DEFAULT_CURRENCY_SETTING,
  SUPPORTED_CURRENCIES,
  addCurrency,
  availableCurrencies,
  currencyDecimals,
  makeDefault,
  parseCurrencySetting,
  turnOff,
} from './currencies';

const setting = { default: 'AED', active: ['AED', 'USD'] };

describe('parseCurrencySetting', () => {
  it('accepts a valid value and the seed value', () => {
    expect(parseCurrencySetting(setting)).toEqual(setting);
    expect(parseCurrencySetting(DEFAULT_CURRENCY_SETTING)).toEqual(
      DEFAULT_CURRENCY_SETTING,
    );
  });

  it('refuses a default that is not active, an empty list, duplicates, unknown or unsupported codes', () => {
    for (const value of [
      { default: 'EUR', active: ['AED', 'USD'] },
      { default: 'AED', active: [] },
      { default: 'AED', active: ['AED', 'AED'] },
      { default: 'AED', active: ['AED', 'ZZZ'] },
      { default: 'KWD', active: ['KWD'] },
      { default: 'aed', active: ['aed'] },
    ]) {
      expect(parseCurrencySetting(value)).toBeNull();
    }
  });

  it('refuses a wrong shape', () => {
    for (const value of [
      null,
      undefined,
      'AED',
      42,
      [],
      {},
      { default: 'AED' },
      { active: ['AED'] },
      { default: 'AED', active: 'AED' },
      { default: 'AED', active: [1] },
      { default: 5, active: ['AED'] },
    ]) {
      expect(parseCurrencySetting(value)).toBeNull();
    }
  });
});

describe('currency changes', () => {
  it('adds a currency and treats an active one as a no-op', () => {
    expect(addCurrency(setting, 'EUR')).toEqual({
      ok: true,
      changed: true,
      setting: { default: 'AED', active: ['AED', 'USD', 'EUR'] },
    });
    expect(addCurrency(setting, 'USD')).toEqual({
      ok: true,
      changed: false,
      setting,
    });
    expect(setting.active).toEqual(['AED', 'USD']);
  });

  it('makes an active currency the default, refuses an inactive one, and treats the default as a no-op', () => {
    expect(makeDefault(setting, 'USD')).toEqual({
      ok: true,
      changed: true,
      setting: { default: 'USD', active: ['AED', 'USD'] },
    });
    expect(makeDefault(setting, 'EUR')).toEqual({
      ok: false,
      reason: 'ADD_FIRST',
    });
    expect(makeDefault(setting, 'AED')).toMatchObject({
      ok: true,
      changed: false,
    });
  });

  it('turns a currency off, refuses the default, and treats an inactive one as a no-op', () => {
    expect(turnOff(setting, 'USD')).toEqual({
      ok: true,
      changed: true,
      setting: { default: 'AED', active: ['AED'] },
    });
    expect(turnOff(setting, 'AED')).toEqual({
      ok: false,
      reason: 'IS_DEFAULT',
    });
    expect(turnOff(setting, 'EUR')).toMatchObject({ ok: true, changed: false });
  });

  it('never leaves the list empty', () => {
    const only = { default: 'AED', active: ['AED'] };
    expect(turnOff(only, 'AED')).toMatchObject({ ok: false });
  });

  it('lists the supported codes that are not active, sorted', () => {
    const available = availableCurrencies(['AED', 'USD']);
    expect(available).not.toContain('AED');
    expect(available).toContain('EUR');
    expect([...available].sort()).toEqual(available);
  });
});

describe('supported currencies', () => {
  it('gives every code 0 or 2 decimals', () => {
    for (const [code, decimals] of Object.entries(SUPPORTED_CURRENCIES)) {
      expect([0, 2]).toContain(decimals);
      expect(code).toMatch(/^[A-Z]{3}$/);
    }
    expect(currencyDecimals('JPY')).toBe(0);
    expect(currencyDecimals('AED')).toBe(2);
  });

  it('leaves out three and four decimal currencies, metals and test codes', () => {
    for (const code of [
      'KWD',
      'BHD',
      'OMR',
      'JOD',
      'IQD',
      'LYD',
      'TND',
      'CLF',
      'UYW',
      'XAU',
      'XXX',
    ]) {
      expect(currencyDecimals(code)).toBeNull();
    }
    expect(currencyDecimals('toString')).toBeNull();
  });
});
