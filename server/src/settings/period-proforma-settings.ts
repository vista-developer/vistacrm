/**
 * The PERIOD_PROFORMAS setting (plan 23, 3): whether the app makes and emails
 * the proforma of each later period by itself, how many days before the due
 * date, and at what time. A missing row means the defaults; a stored value
 * that does not parse also means the defaults (logged once by the service).
 */
import {
  PERIOD_PROFORMA_DAYS_MAX,
  PERIOD_PROFORMA_DEFAULTS,
} from '../common/constants';

export type PeriodProformaSetting = {
  auto: boolean;
  daysBefore: number;
  /** "HH:mm", company time. */
  sendTime: string;
};

export const DEFAULT_PERIOD_PROFORMA_SETTINGS: Readonly<PeriodProformaSetting> =
  PERIOD_PROFORMA_DEFAULTS;

const SEND_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function copyOfPeriodProformaSettings(
  setting: Readonly<PeriodProformaSetting>,
): PeriodProformaSetting {
  return { ...setting };
}

/** Null for anything that is not exactly a full, valid setting. */
export function parsePeriodProformaSettings(
  value: unknown,
): PeriodProformaSetting | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const { auto, daysBefore, sendTime } = value as Record<string, unknown>;
  if (typeof auto !== 'boolean') return null;
  if (
    typeof daysBefore !== 'number' ||
    !Number.isInteger(daysBefore) ||
    daysBefore < 0 ||
    daysBefore > PERIOD_PROFORMA_DAYS_MAX
  ) {
    return null;
  }
  if (typeof sendTime !== 'string' || !SEND_TIME.test(sendTime)) return null;
  return { auto, daysBefore, sendTime };
}
