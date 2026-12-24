/**
 * The lead funnel (plan 26 A2.4.2). Pure: the service counts the cohort's leads
 * by status (and the won ones), this turns them into the steps. A cohort is the
 * leads added in a period, and how far each has got today.
 */
import type { LeadStatus } from './leads.types';

export type StatusCounts = Partial<Record<LeadStatus, number>>;

/** Mirrored in client/src/types/index.ts. */
export type FunnelCounts = {
  /** Every lead added in the period, junk included. */
  added: number;
  /** CONTACTED, QUALIFIED, UNQUALIFIED or CONVERTED. */
  contacted: number;
  /** QUALIFIED or CONVERTED. */
  qualified: number;
  /** CONVERTED. */
  converted: number;
  /** Converted and its deal is in the Won stage; null without DEALS view. */
  won: number | null;
};

export type AlsoCounted = {
  stillNew: number;
  attempted: number;
  unqualified: number;
  junk: number;
};

/** Every status, so a status added later is a compile error here. */
const ALL_STATUSES: Record<LeadStatus, true> = {
  NEW: true,
  ATC: true,
  CONTACTED: true,
  QUALIFIED: true,
  UNQUALIFIED: true,
  JUNK: true,
  CONVERTED: true,
};

export const LEAD_STATUS_LIST = Object.keys(ALL_STATUSES) as LeadStatus[];

export function funnelCounts(
  statuses: StatusCounts,
  won: number | null,
): { funnel: FunnelCounts; alsoCounted: AlsoCounted } {
  const n = (status: LeadStatus): number => statuses[status] ?? 0;
  const added = LEAD_STATUS_LIST.reduce((sum, status) => sum + n(status), 0);
  return {
    funnel: {
      added,
      contacted:
        n('CONTACTED') + n('QUALIFIED') + n('UNQUALIFIED') + n('CONVERTED'),
      qualified: n('QUALIFIED') + n('CONVERTED'),
      converted: n('CONVERTED'),
      won,
    },
    alsoCounted: {
      stillNew: n('NEW'),
      attempted: n('ATC'),
      unqualified: n('UNQUALIFIED'),
      junk: n('JUNK'),
    },
  };
}
