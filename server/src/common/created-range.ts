/**
 * The "added between" filter on a `createdAt` timestamp, shared by the leads
 * and deals lists and the dashboard (plan 26). Pure: company days become
 * instants in the company's time zone, so a record made at 20:30 UTC on
 * 31 December belongs to 1 January in Dubai. `createdTo` is inclusive.
 */
import { addLocalDays, parseLocalDate, startOfDay } from './company-time';
import { fieldError } from './errors/field-error';

export const MSG_BAD_DATE = 'Enter a valid date';
export const MSG_RANGE_ORDER = 'Choose a date on or after the first date';

export type CreatedRange = {
  createdFrom?: string | undefined;
  createdTo?: string | undefined;
};

/**
 * The where-fragment for `createdAt`, or null when neither date is given.
 * Throws 400 on `createdFrom` / `createdTo` for an impossible date or a range
 * that ends before it starts.
 */
export function createdAtRange(
  range: CreatedRange,
  timeZone: string,
): { createdAt: { gte?: Date; lt?: Date } } | null {
  const { createdFrom, createdTo } = range;
  if (createdFrom !== undefined && parseLocalDate(createdFrom) === null) {
    throw fieldError('createdFrom', MSG_BAD_DATE);
  }
  if (createdTo !== undefined && parseLocalDate(createdTo) === null) {
    throw fieldError('createdTo', MSG_BAD_DATE);
  }
  if (
    createdFrom !== undefined &&
    createdTo !== undefined &&
    createdTo < createdFrom
  ) {
    throw fieldError('createdTo', MSG_RANGE_ORDER);
  }
  if (createdFrom === undefined && createdTo === undefined) return null;
  return {
    createdAt: {
      ...(createdFrom === undefined
        ? {}
        : { gte: startOfDay(createdFrom, timeZone) }),
      ...(createdTo === undefined
        ? {}
        : { lt: startOfDay(addLocalDays(createdTo, 1), timeZone) }),
    },
  };
}
