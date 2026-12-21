/**
 * The PROFORMAS setting (plan 20, 3.4): numbering, days to pay and the email
 * texts. A missing row means the defaults; a stored value that does not parse
 * is never repaired. The number pattern rules are the quotations' own.
 */
import {
  PROFORMA_DUE_DAYS_MAX,
  QUOTATION_EMAIL_MESSAGE_MAX,
  QUOTATION_EMAIL_SUBJECT_MAX,
} from '../common/constants';
import {
  QUOTATION_PREFIX_PATTERN,
  RESET_PERIODS,
  numberPatternProblem,
  type ResetEvery,
} from './quotation-settings';

export type ProformaSetting = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: ResetEvery;
  dueDays: number;
  emailSubject: string;
  emailMessage: string;
};

export const DEFAULT_PROFORMA_SETTINGS: Readonly<ProformaSetting> = {
  prefix: 'PI',
  numberPattern: '{PREFIX}-{YYYY}-{SEQ}',
  sequenceDigits: 4,
  resetEvery: 'YEAR',
  dueDays: 7,
  emailSubject: 'Proforma invoice {number} from {company}',
  emailMessage:
    'Dear {name},\n\nPlease find attached our proforma invoice {number} for {period}, due on {dueDate}.\n\nKind regards,\n{sender}',
};

export function copyOfProformaSettings(
  setting: Readonly<ProformaSetting>,
): ProformaSetting {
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

/** Null for anything that is not a full, valid setting. */
export function parseProformaSettings(value: unknown): ProformaSetting | null {
  if (!isRecord(value)) return null;
  const {
    prefix,
    numberPattern,
    sequenceDigits,
    resetEvery,
    dueDays,
    emailSubject,
    emailMessage,
  } = value;
  if (typeof prefix !== 'string' || !QUOTATION_PREFIX_PATTERN.test(prefix)) {
    return null;
  }
  if (
    typeof dueDays !== 'number' ||
    !Number.isInteger(dueDays) ||
    dueDays < 0 ||
    dueDays > PROFORMA_DUE_DAYS_MAX
  ) {
    return null;
  }
  const subject = textBetween(emailSubject, 1, QUOTATION_EMAIL_SUBJECT_MAX);
  const message = textBetween(emailMessage, 1, QUOTATION_EMAIL_MESSAGE_MAX);
  if (subject === null || message === null) return null;
  if (
    typeof numberPattern !== 'string' ||
    typeof sequenceDigits !== 'number' ||
    !Number.isInteger(sequenceDigits) ||
    sequenceDigits < 1 ||
    sequenceDigits > 6
  ) {
    return null;
  }
  const reset = RESET_PERIODS.find((period) => period === resetEvery);
  if (reset === undefined) return null;
  if (numberPatternProblem(numberPattern, reset) !== null) return null;
  return {
    prefix,
    numberPattern,
    sequenceDigits,
    resetEvery: reset,
    dueDays,
    emailSubject: subject,
    emailMessage: message,
  };
}
