const PHONE_LIKE = /^[\d\s+\-().]+$/;
const MIN_DIGITS = 3;

/**
 * Digits to look for in a stored E.164 phone when the search text looks like a
 * phone number (only digits, spaces and + - ( ) . with at least 3 digits).
 * A leading 00 or 0 (trunk prefix) is dropped. Null when the text is not
 * phone-like, so the caller searches names instead.
 */
export function phoneSearchDigits(text: string): string | null {
  const trimmed = text.trim();
  if (!PHONE_LIKE.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < MIN_DIGITS) return null;
  let rest = digits;
  if (rest.startsWith('00')) rest = rest.slice(2);
  else if (rest.startsWith('0')) rest = rest.slice(1);
  return rest.length >= MIN_DIGITS ? rest : null;
}
