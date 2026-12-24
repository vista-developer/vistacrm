/**
 * The period of a report (plan 26 B.4.1, B.5.4). Pure: company dates only,
 * `YYYY-MM-DD`; no clock and no time zone in here.
 */
import { addLocalDays, parseLocalDate } from '../common/company-time';
import { REPORT_MAX_DAYS } from '../common/constants';
import { MSG_BAD_DATE, MSG_RANGE_ORDER } from '../common/created-range';
import { fieldError } from '../common/errors/field-error';

export const MSG_PERIOD_TOO_LONG = 'Choose a period of up to one year';

export type ReportWindow = { from: string; to: string };

/**
 * The checked period: both days are real dates, `to` is not before `from` and
 * the period is at most `REPORT_MAX_DAYS` days, both days counted. Throws 400
 * on the field that is wrong.
 */
export function reportPeriod(period: ReportWindow): ReportWindow {
  if (parseLocalDate(period.from) === null) {
    throw fieldError('from', MSG_BAD_DATE);
  }
  if (parseLocalDate(period.to) === null) {
    throw fieldError('to', MSG_BAD_DATE);
  }
  if (period.to < period.from) throw fieldError('to', MSG_RANGE_ORDER);
  if (period.to > addLocalDays(period.from, REPORT_MAX_DAYS - 1)) {
    throw fieldError('to', MSG_PERIOD_TOO_LONG);
  }
  return { from: period.from, to: period.to };
}

/** How many months the period touches, the first and the last included. */
export function monthSpan(from: string, to: string): number {
  const start = parseLocalDate(from);
  const end = parseLocalDate(to);
  if (start === null || end === null) {
    throw new RangeError('Invalid calendar date');
  }
  return end.year * 12 + end.month - (start.year * 12 + start.month) + 1;
}

/** Days in the period, both days counted. */
export function periodDays(from: string, to: string): number {
  const start = parseLocalDate(from);
  const end = parseLocalDate(to);
  if (start === null || end === null) {
    throw new RangeError('Invalid calendar date');
  }
  const ms =
    Date.UTC(end.year, end.month - 1, end.day) -
    Date.UTC(start.year, start.month - 1, start.day);
  return Math.round(ms / 86_400_000) + 1;
}

/** The same number of days just before `from`. */
export function previousWindow(
  from: string,
  to: string,
): { previousFrom: string; previousTo: string } {
  const days = periodDays(from, to);
  return {
    previousFrom: addLocalDays(from, -days),
    previousTo: addLocalDays(from, -1),
  };
}
