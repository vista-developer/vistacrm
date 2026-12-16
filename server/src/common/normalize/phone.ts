import { PhoneNumberFormat, PhoneNumberUtil } from 'google-libphonenumber';

export const DEFAULT_PHONE_REGION = 'AE';

export type PhoneResult = { valid: true; e164: string } | { valid: false };

const INVALID: PhoneResult = { valid: false };
const util = PhoneNumberUtil.getInstance();

/**
 * Raw phone text to E.164. Input starting with + or 00 is international;
 * anything else is parsed in the default region. Never throws, never logs.
 */
export function normalizePhone(
  input: string,
  defaultRegion: string = DEFAULT_PHONE_REGION,
): PhoneResult {
  try {
    let raw = input.trim();
    if (raw === '' || /[A-Za-z]/.test(raw)) return INVALID;
    const international = raw.startsWith('+') || raw.startsWith('00');
    if (raw.startsWith('00')) raw = `+${raw.slice(2)}`;
    const parsed = util.parseAndKeepRawInput(
      raw,
      international ? undefined : defaultRegion,
    );
    if (!util.isValidNumber(parsed)) return INVALID;
    return { valid: true, e164: util.format(parsed, PhoneNumberFormat.E164) };
  } catch {
    return INVALID;
  }
}
