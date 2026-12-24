/**
 * Leads received per owner (plan 26 A2.10). Pure: the service counts the
 * cohort by owner and status, this folds the statuses into the dashboard's
 * columns, orders the rows and makes the totals. The cohort is the leads
 * list's own "added between" filter, so every count opens as a list total.
 */
import type { LeadStatus } from './leads.types';

export const LEADS_BY_OWNER_MAX_ROWS = 50;

/** The counts of one row or of the totals line. */
export type OwnerCounts = {
  received: number;
  new: number;
  atc: number;
  contacted: number;
  qualified: number;
  converted: number;
  /** UNQUALIFIED and JUNK together. */
  closed: number;
};

export type OwnerRef = { id: string; name: string; active: boolean };
export type OwnerLeadRow = { owner: OwnerRef } & OwnerCounts;

export type OwnerStatusGroup = {
  ownerId: string;
  status: LeadStatus;
  count: number;
};

const NO_COUNTS: OwnerCounts = {
  received: 0,
  new: 0,
  atc: 0,
  contacted: 0,
  qualified: 0,
  converted: 0,
  closed: 0,
};

/** The column a status counts in; every status is in exactly one. */
function column(status: LeadStatus): Exclude<keyof OwnerCounts, 'received'> {
  switch (status) {
    case 'NEW':
      return 'new';
    case 'ATC':
      return 'atc';
    case 'CONTACTED':
      return 'contacted';
    case 'QUALIFIED':
      return 'qualified';
    case 'CONVERTED':
      return 'converted';
    case 'UNQUALIFIED':
    case 'JUNK':
      return 'closed';
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

/** Counts per owner id, statuses folded into columns, `received` their sum. */
export function foldOwnerCounts(
  groups: readonly OwnerStatusGroup[],
): Map<string, OwnerCounts> {
  const byOwner = new Map<string, OwnerCounts>();
  for (const group of groups) {
    const counts = byOwner.get(group.ownerId) ?? { ...NO_COUNTS };
    counts[column(group.status)] += group.count;
    counts.received += group.count;
    byOwner.set(group.ownerId, counts);
  }
  return byOwner;
}

/**
 * Rows by received (most first) then name, at most `max`; the totals cover
 * every owner in reach, not only the rows shown. An owner with no known name
 * is left out of the rows but still counted in the totals.
 */
export function ownerRows(
  counts: ReadonlyMap<string, OwnerCounts>,
  owners: ReadonlyMap<string, OwnerRef>,
  max: number = LEADS_BY_OWNER_MAX_ROWS,
): { rows: OwnerLeadRow[]; totals: OwnerCounts } {
  const totals: OwnerCounts = { ...NO_COUNTS };
  const rows: OwnerLeadRow[] = [];
  for (const [ownerId, own] of counts) {
    for (const key of Object.keys(totals) as (keyof OwnerCounts)[]) {
      totals[key] += own[key];
    }
    const owner = owners.get(ownerId);
    if (owner !== undefined && own.received > 0) rows.push({ owner, ...own });
  }
  rows.sort(
    (a, b) =>
      b.received - a.received ||
      a.owner.name.localeCompare(b.owner.name) ||
      a.owner.id.localeCompare(b.owner.id),
  );
  return { rows: rows.slice(0, max), totals };
}
