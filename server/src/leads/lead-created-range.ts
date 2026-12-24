/**
 * The "Added between" filter of the leads list (plan 26). The rule itself is
 * shared with the deals list in `common/created-range.ts`.
 */
import {
  createdAtRange,
  MSG_BAD_DATE,
  MSG_RANGE_ORDER,
  type CreatedRange,
} from '../common/created-range';
import type { Prisma } from '../generated/prisma/client';

export { MSG_BAD_DATE, MSG_RANGE_ORDER };

/** The where-fragment for a lead's `createdAt`, or null when neither date is given. */
export function createdRangeWhere(
  range: CreatedRange,
  timeZone: string,
): Prisma.LeadWhereInput | null {
  return createdAtRange(range, timeZone);
}
