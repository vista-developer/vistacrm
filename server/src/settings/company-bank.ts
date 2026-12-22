/**
 * The COMPANY_BANK setting (plan 20, 3.4): the bank details a proforma prints.
 * A setting of its own, never part of COMPANY_PROFILE: the quotation send
 * copies the whole profile into its frozen content, and `readQuotationContent`
 * rejects keys it does not know. Nothing here reads the database.
 */
export const BANK_NAME_MAX = 120;
export const IBAN_MIN = 15;
export const IBAN_MAX = 34;
export const ACCOUNT_NUMBER_MAX = 34;

export type CompanyBankDetails = {
  accountName: string;
  bankName: string;
  /** Upper case, no spaces. */
  iban: string;
  /** Letters, digits, spaces and dashes; optional. */
  accountNumber: string | null;
  /** Optional. */
  branch: string | null;
  /** 8 or 11 characters, upper case. */
  swift: string | null;
};

/** Spaces removed, upper case. Anything that is not text is returned as it came. */
export function normalizeIban(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

/** Length, shape and the mod-97 check of ISO 13616; `value` is already normalised. */
export function ibanValid(value: string): boolean {
  if (value.length < IBAN_MIN || value.length > IBAN_MAX) return false;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(value)) return false;
  const rearranged = value.slice(4) + value.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const digits =
      char >= 'A' && char <= 'Z' ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of digits) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

export function accountNumberValid(value: string): boolean {
  return (
    value.length <= ACCOUNT_NUMBER_MAX &&
    /^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(value)
  );
}

export function swiftValid(value: string): boolean {
  return /^[A-Z0-9]{8}$|^[A-Z0-9]{11}$/.test(value);
}

/** The last four characters, for the audit row; never the whole number. */
export function ibanEnd(iban: string): string {
  return iban.slice(-4);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function name(value: unknown): string | null {
  return typeof value === 'string' &&
    value.trim() !== '' &&
    value.length <= BANK_NAME_MAX
    ? value
    : null;
}

/** Null for anything that is not a valid stored value. */
export function parseCompanyBank(value: unknown): CompanyBankDetails | null {
  if (!isRecord(value)) return null;
  const { accountName, bankName, iban, swift, accountNumber, branch } = value;
  const account = name(accountName);
  const bank = name(bankName);
  if (account === null || bank === null) return null;
  if (typeof iban !== 'string' || !ibanValid(iban)) return null;
  if (swift !== null && swift !== undefined) {
    if (typeof swift !== 'string' || !swiftValid(swift)) return null;
  }
  // Both came later: a value saved before them has neither.
  if (accountNumber !== null && accountNumber !== undefined) {
    if (typeof accountNumber !== 'string' || !accountNumberValid(accountNumber))
      return null;
  }
  if (branch !== null && branch !== undefined && name(branch) === null) {
    return null;
  }
  return {
    accountName: account,
    bankName: bank,
    iban,
    accountNumber: typeof accountNumber === 'string' ? accountNumber : null,
    branch: typeof branch === 'string' ? branch : null,
    swift: typeof swift === 'string' ? swift : null,
  };
}
