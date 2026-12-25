/**
 * The COMPANY_PROFILE setting (plan 19, section 3): what is printed at the top
 * of quotations. `legalName` falls back to the company's own name when the row
 * is missing. Nothing here reads the database.
 */
export const COMPANY_ADDRESS_LINES_MAX = 4;
export const COMPANY_ADDRESS_LINE_MAX = 120;
export const COMPANY_LEGAL_NAME_MIN = 2;
export const COMPANY_LEGAL_NAME_MAX = 200;
export const COMPANY_EMAIL_MAX = 254;
export const COMPANY_WEBSITE_MAX = 200;

export type CompanyProfile = {
  legalName: string;
  addressLines: string[];
  /** 15 digits. */
  trn: string | null;
  /** E.164. */
  phone: string | null;
  /** E.164, at most 2, printed after the phone in the quotation footer. */
  additionalPhones: string[];
  email: string | null;
  /** Plan 28 (Q21): who answers privacy requests; null means use `email`. */
  privacyEmail: string | null;
  website: string | null;
};

const E164 = /^\+[1-9]\d{6,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What a company without a saved profile prints. */
export function defaultCompanyProfile(companyName: string): CompanyProfile {
  return {
    legalName: companyName,
    addressLines: [],
    trn: null,
    phone: null,
    additionalPhones: [],
    email: null,
    privacyEmail: null,
    website: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type Optional = string | null;

function optionalText(
  value: unknown,
  accept: (text: string) => boolean,
): Optional {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' && accept(value) ? value : 'invalid';
}

/** Null for anything that is not a valid stored profile. */
export function parseCompanyProfile(value: unknown): CompanyProfile | null {
  if (!isRecord(value)) return null;
  const {
    legalName,
    addressLines,
    trn,
    phone,
    email,
    privacyEmail,
    website,
    additionalPhones,
  } = value;
  if (
    typeof legalName !== 'string' ||
    legalName.trim().length < COMPANY_LEGAL_NAME_MIN ||
    legalName.length > COMPANY_LEGAL_NAME_MAX
  ) {
    return null;
  }
  if (
    !Array.isArray(addressLines) ||
    addressLines.length > COMPANY_ADDRESS_LINES_MAX
  ) {
    return null;
  }
  const lines: string[] = [];
  for (const line of addressLines as unknown[]) {
    if (
      typeof line !== 'string' ||
      line.trim() === '' ||
      line.length > COMPANY_ADDRESS_LINE_MAX
    ) {
      return null;
    }
    lines.push(line);
  }
  const trnValue = optionalText(trn, (text) => /^\d{15}$/.test(text));
  const phoneValue = optionalText(phone, (text) => E164.test(text));
  const emailValue = optionalText(
    email,
    (text) => text.length <= COMPANY_EMAIL_MAX && EMAIL.test(text),
  );
  const privacyEmailValue = optionalText(
    privacyEmail,
    (text) => text.length <= COMPANY_EMAIL_MAX && EMAIL.test(text),
  );
  const websiteValue = optionalText(
    website,
    (text) => text.trim() !== '' && text.length <= COMPANY_WEBSITE_MAX,
  );
  const extra: string[] = [];
  if (additionalPhones !== undefined) {
    if (!Array.isArray(additionalPhones) || additionalPhones.length > 2) {
      return null;
    }
    for (const entry of additionalPhones as unknown[]) {
      if (typeof entry !== 'string' || !E164.test(entry)) return null;
      extra.push(entry);
    }
  }
  if (
    trnValue === 'invalid' ||
    phoneValue === 'invalid' ||
    emailValue === 'invalid' ||
    privacyEmailValue === 'invalid' ||
    websiteValue === 'invalid'
  ) {
    return null;
  }
  return {
    legalName,
    addressLines: lines,
    trn: trnValue,
    phone: phoneValue,
    additionalPhones: extra,
    email: emailValue,
    privacyEmail: privacyEmailValue,
    website: websiteValue,
  };
}
