/**
 * The "due" filter of the follow-ups list (plan 26 A2.11) and the dashboard's
 * follow-up counts: one definition of late, due today and open. Pure.
 */
import { dateRangeOn } from '../common/created-range';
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

/** The follow-ups list's `view` choices. */
export type FollowUpViewName = 'DUE' | 'UPCOMING' | 'DONE' | 'ALL';

/** Closed: done, or cancelled by hand (not dropped with a plan). */
export const VIEW_DONE: Prisma.FollowUpWhereInput = {
  OR: [{ status: 'DONE' }, { status: 'CANCELLED', planId: null }],
};

/**
 * What each list view shows, in one place so the dashboard's counts equal the
 * list's totals. `ALL` is open plus closed (plan steps not reached yet or
 * dropped with the plan stay out).
 */
export function viewWhere(
  view: FollowUpViewName,
  tomorrow: Date,
): Prisma.FollowUpWhereInput {
  switch (view) {
    case 'DUE':
      return { status: 'OPEN', dueAt: { lt: tomorrow } };
    case 'UPCOMING':
      return { status: 'OPEN', dueAt: { gte: tomorrow } };
    case 'DONE':
      return VIEW_DONE;
    case 'ALL':
      return {
        OR: [
          { status: { in: ['OPEN', 'DONE'] } },
          { status: 'CANCELLED', planId: null },
        ],
      };
    default: {
      const unreachable: never = view;
      return unreachable;
    }
  }
}

/**
 * "Due between": company days on `dueAt`, both included, or null when neither
 * is given. Throws 400 on `dueFrom` / `dueTo` for a bad date or a range that
 * ends before it starts.
 */
export function dueRange(
  range: { dueFrom?: string | undefined; dueTo?: string | undefined },
  timeZone: string,
): Prisma.FollowUpWhereInput | null {
  return dateRangeOn(
    'dueAt',
    { from: range.dueFrom, to: range.dueTo },
    { from: 'dueFrom', to: 'dueTo' },
    timeZone,
  );
}
