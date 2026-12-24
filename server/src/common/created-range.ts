/**
 * The "added between" filter on a `createdAt` timestamp, shared by the leads
 * and deals lists and the dashboard (plan 26), and its general form
 * `dateRangeOn` for any timestamp column (the deals list's "closed between").
 * Pure: company days become instants in the company's time zone, so a record
 * made at 20:30 UTC on 31 December belongs to 1 January in Dubai. The last day
 * is inclusive.
 */
import { addLocalDays, parseLocalDate, startOfDay } from './company-time';
import { fieldError } from './errors/field-error';

export const MSG_BAD_DATE = 'Enter a valid date';
export const MSG_RANGE_ORDER = 'Choose a date on or after the first date';

export type CreatedRange = {
  createdFrom?: string | undefined;
  createdTo?: string | undefined;
};

/** The names a bad date or range is reported on. */
export type RangeFields = { from: string; to: string };

/**
 * The where-fragment for a timestamp column over company days (both days
 * included), or null when neither date is given. Throws 400 on `names.from` /
 * `names.to` for an impossible date or a range that ends before it starts.
 */
export function dateRangeOn<F extends string>(
  field: F,
  range: { from?: string | undefined; to?: string | undefined },
  names: RangeFields,
  timeZone: string,
): Record<F, { gte?: Date; lt?: Date }> | null {
  const { from, to } = range;
  if (from !== undefined && parseLocalDate(from) === null) {
    throw fieldError(names.from, MSG_BAD_DATE);
  }
  if (to !== undefined && parseLocalDate(to) === null) {
    throw fieldError(names.to, MSG_BAD_DATE);
  }
  if (from !== undefined && to !== undefined && to < from) {
    throw fieldError(names.to, MSG_RANGE_ORDER);
  }
  if (from === undefined && to === undefined) return null;
  const bounds = {
    ...(from === undefined ? {} : { gte: startOfDay(from, timeZone) }),
    ...(to === undefined
      ? {}
      : { lt: startOfDay(addLocalDays(to, 1), timeZone) }),
  };
  return { [field]: bounds } as Record<F, { gte?: Date; lt?: Date }>;
}

/**
 * The where-fragment for `createdAt`, or null when neither date is given.
 * Throws 400 on `createdFrom` / `createdTo` for an impossible date or a range
 * that ends before it starts.
 */
export function createdAtRange(
  range: CreatedRange,
  timeZone: string,
): { createdAt: { gte?: Date; lt?: Date } } | null {
  return dateRangeOn(
    'createdAt',
    { from: range.createdFrom, to: range.createdTo },
    { from: 'createdFrom', to: 'createdTo' },
    timeZone,
  );
}
