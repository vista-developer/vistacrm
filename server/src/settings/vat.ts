/** Used when the company has no VAT setting row (percent, two decimals). */
export const DEFAULT_VAT_RATE = '5.00';

/** Value of the VAT setting, as stored. */
export type VatSetting = { rate: string };

const RATE_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;

/** `5` -> `5.00`, `5.5` -> `5.50`. Input already matches RATE_PATTERN. */
function twoDecimals(rate: string): string {
  const [whole = '0', fraction = ''] = rate.split('.');
  return `${whole.replace(/^0+(?=\d)/, '')}.${fraction.padEnd(2, '0')}`;
}

/**
 * Checks the stored JSON of the VAT setting: an object whose `rate` is a
 * string percent from 0 to 100 with at most two decimals. Null for anything
 * else; the caller decides what that means.
 */
export function parseVatSetting(value: unknown): VatSetting | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const { rate } = value as Record<string, unknown>;
  if (typeof rate !== 'string' || !RATE_PATTERN.test(rate)) return null;
  const [whole = '0', fraction = ''] = rate.split('.');
  if (
    Number(whole) > 100 ||
    (Number(whole) === 100 && /[1-9]/.test(fraction))
  ) {
    return null;
  }
  return { rate: twoDecimals(rate) };
}
