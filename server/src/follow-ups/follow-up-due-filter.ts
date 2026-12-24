/**
 * The "due" filter of the follow-ups list (plan 26 A2.11) and the dashboard's
 * follow-up counts: one definition of late, due today and open. Pure.
 */
import type { Prisma } from '../generated/prisma/client';

export const FOLLOW_UP_DUE_FILTERS = ['LATE', 'TODAY', 'OPEN'] as const;
export type FollowUpDue = (typeof FOLLOW_UP_DUE_FILTERS)[number];

/** Due before now. Callers add the OPEN status. */
export const DUE_LATE = (now: Date): Prisma.FollowUpWhereInput => ({
  dueAt: { lt: now },
});

/** Due from now to the end of the company day. Callers add the OPEN status. */
export const DUE_TODAY = (
  now: Date,
  tomorrow: Date,
): Prisma.FollowUpWhereInput => ({ dueAt: { gte: now, lt: tomorrow } });

/**
 * The rows of a `due` filter: status OPEN, plus the late or today fragment.
 * `OPEN` is every open follow-up, due or not.
 */
export function dueWhere(
  due: FollowUpDue,
  now: Date,
  tomorrow: Date,
): Prisma.FollowUpWhereInput[] {
  switch (due) {
    case 'LATE':
      return [{ status: 'OPEN' }, DUE_LATE(now)];
    case 'TODAY':
      return [{ status: 'OPEN' }, DUE_TODAY(now, tomorrow)];
    case 'OPEN':
      return [{ status: 'OPEN' }];
    default: {
      const unreachable: never = due;
      return unreachable;
    }
  }
}
