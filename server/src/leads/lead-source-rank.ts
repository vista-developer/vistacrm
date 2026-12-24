/**
 * Where leads came from (plan 26 A2.11). Pure: the service counts the cohort
 * by source, this ranks the sources. A lead with no source is its own row
 * (`source: null`).
 */
export const LEAD_SOURCE_ROWS = 10;

export type SourceGroup = { sourceId: string | null; count: number };
export type SourceRow = {
  source: { id: string; name: string } | null;
  count: number;
};

/** Rows by count (most first) then name, at most `max`; `others` is the rest and `total` the whole cohort. */
export function rankSources(
  groups: readonly SourceGroup[],
  names: ReadonlyMap<string, string>,
  max: number = LEAD_SOURCE_ROWS,
): { rows: SourceRow[]; others: number; total: number } {
  const rows: SourceRow[] = [];
  let total = 0;
  for (const group of groups) {
    total += group.count;
    if (group.count <= 0) continue;
    if (group.sourceId === null) {
      rows.push({ source: null, count: group.count });
      continue;
    }
    const name = names.get(group.sourceId);
    // A source that cannot be named still counts in the total and in "others".
    if (name === undefined) continue;
    rows.push({ source: { id: group.sourceId, name }, count: group.count });
  }
  rows.sort(
    (a, b) =>
      b.count - a.count ||
      (a.source?.name ?? '').localeCompare(b.source?.name ?? '') ||
      (a.source?.id ?? '').localeCompare(b.source?.id ?? ''),
  );
  const shown = rows.slice(0, max);
  const shownCount = shown.reduce((sum, row) => sum + row.count, 0);
  return { rows: shown, others: total - shownCount, total };
}
