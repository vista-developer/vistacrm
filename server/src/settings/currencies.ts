/**
 * Pure currency data shared by the settings service, the deal DTOs and the seed.
 * Amounts are stored as Decimal(14,2), so currencies with 3 or 4 decimals
 * (BHD, IQD, JOD, KWD, LYD, OMR, TND, CLF, UYW) are left out, as are metals,
 * funds and test codes (XAU, XXX and similar).
 */

/** Active ISO 4217 code mapped to its number of decimals (0 or 2). */
// prettier-ignore
export const SUPPORTED_CURRENCIES: Readonly<Record<string, 0 | 2>> = {
  AED: 2, AFN: 2, ALL: 2, AMD: 2, AOA: 2, ARS: 2, AUD: 2, AWG: 2,
  AZN: 2, BAM: 2, BBD: 2, BDT: 2, BIF: 0, BMD: 2, BND: 2, BOB: 2,
  BRL: 2, BSD: 2, BTN: 2, BWP: 2, BYN: 2, BZD: 2, CAD: 2, CDF: 2, CHF: 2,
  CLP: 0, CNY: 2, COP: 2, CRC: 2, CUP: 2, CVE: 2, CZK: 2, DJF: 0, DKK: 2,
  DOP: 2, DZD: 2, EGP: 2, ERN: 2, ETB: 2, EUR: 2, FJD: 2, FKP: 2, GBP: 2,
  GEL: 2, GHS: 2, GIP: 2, GMD: 2, GNF: 0, GTQ: 2, GYD: 2, HKD: 2, HNL: 2,
  HTG: 2, HUF: 2, IDR: 2, ILS: 2, INR: 2, IRR: 2, ISK: 0, JMD: 2, JPY: 0,
  KES: 2, KGS: 2, KHR: 2, KMF: 0, KPW: 2, KRW: 0, KYD: 2, KZT: 2, LAK: 2,
  LBP: 2, LKR: 2, LRD: 2, LSL: 2, MAD: 2, MDL: 2, MGA: 2, MKD: 2, MMK: 2,
  MNT: 2, MOP: 2, MRU: 2, MUR: 2, MVR: 2, MWK: 2, MXN: 2, MYR: 2, MZN: 2,
  NAD: 2, NGN: 2, NIO: 2, NOK: 2, NPR: 2, NZD: 2, PAB: 2, PEN: 2, PGK: 2,
  PHP: 2, PKR: 2, PLN: 2, PYG: 0, QAR: 2, RON: 2, RSD: 2, RUB: 2, RWF: 0,
  SAR: 2, SBD: 2, SCR: 2, SDG: 2, SEK: 2, SGD: 2, SHP: 2, SLE: 2, SOS: 2,
  SRD: 2, SSP: 2, STN: 2, SVC: 2, SYP: 2, SZL: 2, THB: 2, TJS: 2, TMT: 2,
  TOP: 2, TRY: 2, TTD: 2, TWD: 2, TZS: 2, UAH: 2, UGX: 0, USD: 2, UYU: 2,
  UZS: 2, VES: 2, VND: 0, VUV: 0, WST: 2, XAF: 0, XCD: 2, XCG: 2, XOF: 0, XPF: 0,
  YER: 2, ZAR: 2, ZMW: 2, ZWG: 2,
};

/** Value of the CURRENCY setting, as stored. */
export type CurrencyOptions = { default: string; active: string[] };

/** What the seed writes when the company has no CURRENCY row yet. */
export const DEFAULT_CURRENCY_SETTING: Readonly<CurrencyOptions> = {
  default: 'AED',
  active: ['AED', 'USD'],
};

/** Decimals of a supported currency; null for an unsupported code. */
export function currencyDecimals(code: string): 0 | 2 | null {
  return Object.prototype.hasOwnProperty.call(SUPPORTED_CURRENCIES, code)
    ? (SUPPORTED_CURRENCIES[code] ?? null)
    : null;
}

export function isSupportedCurrency(code: unknown): code is string {
  return typeof code === 'string' && currencyDecimals(code) !== null;
}

/**
 * Checks the stored JSON of the CURRENCY setting: an object, `active` a
 * non-empty list of unique supported codes, `default` one of them. Returns
 * null for anything else; the caller decides what that means.
 */
export function parseCurrencySetting(value: unknown): CurrencyOptions | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const { active, default: preferred } = record;
  if (!Array.isArray(active) || active.length === 0) return null;
  const codes: string[] = [];
  for (const code of active as unknown[]) {
    if (!isSupportedCurrency(code) || codes.includes(code)) return null;
    codes.push(code);
  }
  if (typeof preferred !== 'string' || !codes.includes(preferred)) return null;
  return { default: preferred, active: codes };
}

export type CurrencyChange =
  | { ok: true; changed: boolean; setting: CurrencyOptions }
  | { ok: false; reason: 'ADD_FIRST' | 'IS_DEFAULT' };

/** Turns a currency on. Already active: no change. */
export function addCurrency(
  setting: CurrencyOptions,
  code: string,
): CurrencyChange {
  if (setting.active.includes(code)) {
    return { ok: true, changed: false, setting };
  }
  return {
    ok: true,
    changed: true,
    setting: { default: setting.default, active: [...setting.active, code] },
  };
}

/** The default must be active. Already the default: no change. */
export function makeDefault(
  setting: CurrencyOptions,
  code: string,
): CurrencyChange {
  if (!setting.active.includes(code)) return { ok: false, reason: 'ADD_FIRST' };
  if (setting.default === code) return { ok: true, changed: false, setting };
  return {
    ok: true,
    changed: true,
    setting: { default: code, active: setting.active },
  };
}

/** The default can never be turned off. Already off: no change. */
export function turnOff(
  setting: CurrencyOptions,
  code: string,
): CurrencyChange {
  if (setting.default === code) return { ok: false, reason: 'IS_DEFAULT' };
  if (!setting.active.includes(code)) {
    return { ok: true, changed: false, setting };
  }
  return {
    ok: true,
    changed: true,
    setting: {
      default: setting.default,
      active: setting.active.filter((item) => item !== code),
    },
  };
}

/** Supported codes that are not active, sorted. */
export function availableCurrencies(active: readonly string[]): string[] {
  return Object.keys(SUPPORTED_CURRENCIES)
    .filter((code) => !active.includes(code))
    .sort();
}
