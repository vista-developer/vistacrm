/**
 * The QUOTATIONS setting (plan 19 section 3, plan 19a 3 and 5.9): numbering,
 * default validity and the email texts. A missing row means the defaults; a
 * stored value that does not parse is never repaired. The old shape (no
 * pattern fields, with `terms`) parses with the defaults filled in; `terms`
 * is read only by the seed and dropped on the next save.
 */
import {
  QUOTATION_EMAIL_MESSAGE_MAX,
  QUOTATION_EMAIL_SUBJECT_MAX,
  QUOTATION_NUMBER_MAX,
} from '../common/constants';

export const QUOTATION_PREFIX_PATTERN = /^[A-Z0-9]{1,10}$/;
export const QUOTATION_VALIDITY_MIN = 1;
export const QUOTATION_VALIDITY_MAX = 365;
export const RESET_PERIODS = ['YEAR', 'MONTH', 'NEVER'] as const;
export type ResetEvery = (typeof RESET_PERIODS)[number];

export type QuotationSetting = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: ResetEvery;
  validityDays: number;
  emailSubject: string;
  emailMessage: string;
};

export const DEFAULT_QUOTATION_SETTINGS: Readonly<QuotationSetting> = {
  prefix: 'QT',
  numberPattern: '{PREFIX}-{YYYY}-{SEQ}',
  sequenceDigits: 4,
  resetEvery: 'YEAR',
  validityDays: 30,
  emailSubject: 'Quotation {number} from {company}',
  emailMessage:
    'Dear {name},\n\nPlease find attached our quotation {number}, valid until {validUntil}.\n\nKind regards,\n{sender}',
};

export function copyOfQuotationSettings(
  setting: Readonly<QuotationSetting>,
): QuotationSetting {
  return { ...setting };
}

// --- the number pattern -------------------------------------------------------------

const TOKEN = /\{([A-Z]+)\}/g;
const LITERAL = /^[A-Z0-9/.-]*$/;
const KNOWN_TOKENS = ['PREFIX', 'YYYY', 'YY', 'MM', 'SEQ'] as const;

/**
 * The first problem of a pattern with its reset rule, or null (plan 19a, 5.9):
 * exactly one {SEQ}; at most one of each other token; only A-Z, 0-9, / - . as
 * literals; starts with a token, a letter or a digit; YEAR needs {YYYY} or
 * {YY}; MONTH needs a year token and {MM}; at most 40 characters.
 */
export function numberPatternProblem(
  pattern: string,
  resetEvery: ResetEvery,
): string | null {
  const tokens = [...pattern.matchAll(TOKEN)].map((match) => match[1] ?? '');
  const rest = pattern.replace(TOKEN, '');
  if (pattern.length < 3 || pattern.length > QUOTATION_NUMBER_MAX) {
    return 'Use 3 to 40 characters';
  }
  if (/[{}]/.test(rest)) return 'Check the {} tokens';
  if (!LITERAL.test(rest)) {
    return 'Use only letters, digits and / - . besides the {} tokens';
  }
  if (
    tokens.some((token) => !(KNOWN_TOKENS as readonly string[]).includes(token))
  ) {
    return 'Use only {PREFIX}, {YYYY}, {YY}, {MM} and {SEQ}';
  }
  if (tokens.filter((token) => token === 'SEQ').length !== 1) {
    return 'Use {SEQ} exactly once';
  }
  if (new Set(tokens).size !== tokens.length) return 'Use each token once';
  if (!/^(\{|[A-Z0-9])/.test(pattern)) {
    return 'Start with a token, a letter or a digit';
  }
  const hasYear = tokens.includes('YYYY') || tokens.includes('YY');
  if (resetEvery === 'YEAR' && !hasYear) {
    return 'Restarting every year needs {YYYY} or {YY}';
  }
  if (resetEvery === 'MONTH' && !(hasYear && tokens.includes('MM'))) {
    return 'Restarting every month needs a year token and {MM}';
  }
  return null;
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

/** Null for anything that is not a full, valid setting. */
export function parseQuotationSettings(
  value: unknown,
): QuotationSetting | null {
  if (!isRecord(value)) return null;
  const {
    prefix,
    validityDays,
    emailSubject,
    emailMessage,
    numberPattern,
    sequenceDigits,
    resetEvery,
  } = value;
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
  const subject = textBetween(emailSubject, 1, QUOTATION_EMAIL_SUBJECT_MAX);
  const message = textBetween(emailMessage, 1, QUOTATION_EMAIL_MESSAGE_MAX);
  if (subject === null || message === null) return null;

  const pattern =
    numberPattern === undefined
      ? DEFAULT_QUOTATION_SETTINGS.numberPattern
      : numberPattern;
  const digits =
    sequenceDigits === undefined
      ? DEFAULT_QUOTATION_SETTINGS.sequenceDigits
      : sequenceDigits;
  const reset =
    resetEvery === undefined
      ? DEFAULT_QUOTATION_SETTINGS.resetEvery
      : resetEvery;
  if (
    typeof pattern !== 'string' ||
    typeof digits !== 'number' ||
    !Number.isInteger(digits) ||
    digits < 1 ||
    digits > 6 ||
    !RESET_PERIODS.some((period) => period === reset)
  ) {
    return null;
  }
  const resetValue = RESET_PERIODS.find((period) => period === reset);
  if (resetValue === undefined) return null;
  if (numberPatternProblem(pattern, resetValue) !== null) return null;
  return {
    prefix,
    numberPattern: pattern,
    sequenceDigits: digits,
    resetEvery: resetValue,
    validityDays,
    emailSubject: subject,
    emailMessage: message,
  };
}

/** The old plain-text terms of a stored value, for the seed only. */
export function legacyTermsOf(value: unknown): string | null {
  return isRecord(value) && typeof value['terms'] === 'string'
    ? value['terms']
    : null;
}
