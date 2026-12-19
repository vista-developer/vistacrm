/**
 * The QUOTATIONS setting (plan 19, section 3): numbering prefix, default
 * validity and the default texts. A missing row means the defaults; a stored
 * value that does not parse is never repaired.
 */
import {
  QUOTATION_EMAIL_MESSAGE_MAX,
  QUOTATION_EMAIL_SUBJECT_MAX,
  QUOTATION_TERMS_MAX,
} from '../common/constants';

export const QUOTATION_PREFIX_PATTERN = /^[A-Z0-9]{1,10}$/;
export const QUOTATION_VALIDITY_MIN = 1;
export const QUOTATION_VALIDITY_MAX = 365;

export type QuotationSetting = {
  prefix: string;
  validityDays: number;
  terms: string | null;
  emailSubject: string;
  emailMessage: string;
};

export const DEFAULT_QUOTATION_SETTINGS: Readonly<QuotationSetting> = {
  prefix: 'QT',
  validityDays: 30,
  terms: null,
  emailSubject: 'Quotation {number} from {company}',
  emailMessage:
    'Dear {name},\n\nPlease find attached our quotation {number}, valid until {validUntil}.\n\nKind regards,\n{sender}',
};

export function copyOfQuotationSettings(
  setting: Readonly<QuotationSetting>,
): QuotationSetting {
  return { ...setting };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textBetween(value: unknown, min: number, max: number): string | null {
  return typeof value === 'string' &&
    value.trim().length >= min &&
    value.length <= max
    ? value
    : null;
}

/**
 * Checks the stored JSON. Null for anything that is not a full, valid
 * setting: prefix 1 to 10 upper-case letters or digits, validity a whole
 * number from 1 to 365, terms null or at most 5000 characters, a subject and
 * a message with text in them.
 */
export function parseQuotationSettings(
  value: unknown,
): QuotationSetting | null {
  if (!isRecord(value)) return null;
  const { prefix, validityDays, terms, emailSubject, emailMessage } = value;
  if (typeof prefix !== 'string' || !QUOTATION_PREFIX_PATTERN.test(prefix)) {
    return null;
  }
  if (
    typeof validityDays !== 'number' ||
    !Number.isInteger(validityDays) ||
    validityDays < QUOTATION_VALIDITY_MIN ||
    validityDays > QUOTATION_VALIDITY_MAX
  ) {
    return null;
  }
  if (
    terms !== null &&
    (typeof terms !== 'string' || terms.length > QUOTATION_TERMS_MAX)
  ) {
    return null;
  }
  const subject = textBetween(emailSubject, 1, QUOTATION_EMAIL_SUBJECT_MAX);
  const message = textBetween(emailMessage, 1, QUOTATION_EMAIL_MESSAGE_MAX);
  if (subject === null || message === null) return null;
  return {
    prefix,
    validityDays,
    terms: terms === undefined ? null : terms,
    emailSubject: subject,
    emailMessage: message,
  };
}
