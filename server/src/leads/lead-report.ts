/**
 * The Sales report's lead part (plan 26 B.5.2). Pure: the service counts the
 * cohort by owner, source and status (and the won ones by owner and source),
 * this folds the counts into the funnel, the staff rows and the source rows.
 * It reuses `funnelCounts` and A2.10's `foldOwnerCounts` / `ownerRows`, so the
 * funnel, the staff table and the report cannot disagree.
 */
import {
  foldOwnerCounts,
  ownerRows,
  type OwnerCounts,
  type OwnerRef,
} from './lead-by-owner';
import {
  funnelCounts,
  type AlsoCounted,
  type FunnelCounts,
  type StatusCounts,
} from './lead-funnel';
import type { LeadStatus } from './leads.types';

/** Leads of the cohort with one owner, source and status. */
export type LeadReportGroup = {
  ownerId: string;
  sourceId: string | null;
  status: LeadStatus;
  count: number;
};

/** Converted leads of the cohort whose deal is won, by owner and source. */
export type LeadWonGroup = {
  ownerId: string;
  sourceId: string | null;
  count: number;
};

/** Mirrored in client/src/types/index.ts. */
export type LeadStaffRow = {
  owner: OwnerRef;
} & OwnerCounts & {
    /** Null without DEALS view. */
    won: number | null;
  };

export type LeadSourceReportRow = {
  source: { id: string; name: string } | null;
  received: number;
  converted: number;
  won: number | null;
};

export type LeadReport = {
  funnel: FunnelCounts;
  alsoCounted: AlsoCounted;
  /** Received (most first) then name; at most the A2.10 row cap. */
  byOwner: LeadStaffRow[];
  /** Every owner in reach, not only the rows shown. */
  ownerTotals: Omit<LeadStaffRow, 'owner'>;
  bySource: LeadSourceReportRow[];
};

/**
 * `wonGroups` is null when the reader has no DEALS view: every `won` is then
 * null, never zero. An owner or source with no known name is left out of the
 * rows but counted in the totals.
 */
export function leadReport(
  groups: readonly LeadReportGroup[],
  wonGroups: readonly LeadWonGroup[] | null,
  owners: ReadonlyMap<string, OwnerRef>,
  sources: ReadonlyMap<string, string>,
): LeadReport {
  const statuses: StatusCounts = {};
  for (const group of groups) {
    statuses[group.status] = (statuses[group.status] ?? 0) + group.count;
  }
  const wonTotal =
    wonGroups === null
      ? null
      : wonGroups.reduce((sum, group) => sum + group.count, 0);
  const { funnel, alsoCounted } = funnelCounts(statuses, wonTotal);

  const counts = foldOwnerCounts(
    groups.map((group) => ({
      ownerId: group.ownerId,
      status: group.status,
      count: group.count,
    })),
  );
  const wonByOwner = new Map<string, number>();
  for (const group of wonGroups ?? []) {
    wonByOwner.set(
      group.ownerId,
      (wonByOwner.get(group.ownerId) ?? 0) + group.count,
    );
  }
  const { rows, totals } = ownerRows(counts, owners);
  const wonOf = (ownerId: string): number | null =>
    wonGroups === null ? null : (wonByOwner.get(ownerId) ?? 0);

  const bySourceMap = new Map<
    string | null,
    { received: number; converted: number; won: number }
  >();
  const sourceOf = (
    sourceId: string | null,
  ): { received: number; converted: number; won: number } => {
    const found = bySourceMap.get(sourceId);
    if (found !== undefined) return found;
    const created = { received: 0, converted: 0, won: 0 };
    bySourceMap.set(sourceId, created);
    return created;
  };
  for (const group of groups) {
    const row = sourceOf(group.sourceId);
    row.received += group.count;
    if (group.status === 'CONVERTED') row.converted += group.count;
  }
  for (const group of wonGroups ?? []) {
    sourceOf(group.sourceId).won += group.count;
  }
  const bySource: LeadSourceReportRow[] = [];
  for (const [sourceId, sums] of bySourceMap) {
    if (sums.received <= 0) continue;
    let source: { id: string; name: string } | null = null;
    if (sourceId !== null) {
      const name = sources.get(sourceId);
      // A source that cannot be named is left out of the rows.
      if (name === undefined) continue;
      source = { id: sourceId, name };
    }
    bySource.push({
      source,
      received: sums.received,
      converted: sums.converted,
      won: wonGroups === null ? null : sums.won,
    });
  }
  bySource.sort(
    (a, b) =>
      b.received - a.received ||
      (a.source?.name ?? '').localeCompare(b.source?.name ?? '') ||
      (a.source?.id ?? '').localeCompare(b.source?.id ?? ''),
  );

  return {
    funnel,
    alsoCounted,
    byOwner: rows.map((row) => ({ ...row, won: wonOf(row.owner.id) })),
    ownerTotals: { ...totals, won: wonTotal },
    bySource,
  };
}
