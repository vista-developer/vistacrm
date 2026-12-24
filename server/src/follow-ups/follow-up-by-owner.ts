/**
 * Open follow-ups per assignee (plan 26 A2.11). Pure: the service counts open,
 * late and due-today follow-ups by assignee (the same fragments as the
 * follow-ups list and `dueCounts`), this joins them, orders the rows and makes
 * the totals.
 */
import { DASHBOARD_STAFF_ROWS } from '../common/constants';

export type StaffCounts = { open: number; today: number; late: number };
export type AssigneeRef = { id: string; name: string; active: boolean };
export type AssigneeRow = { assignee: AssigneeRef } & StaffCounts;

/** Counts of one kind per assignee id. */
export type CountsByAssignee = ReadonlyMap<string, number>;

/**
 * Rows by late (most first), open, then name, at most `max`. The totals cover
 * every assignee in reach, not only the rows shown. An assignee with no known
 * name is left out of the rows but counted in the totals.
 */
export function assigneeRows(
  open: CountsByAssignee,
  today: CountsByAssignee,
  late: CountsByAssignee,
  people: ReadonlyMap<string, AssigneeRef>,
  max: number = DASHBOARD_STAFF_ROWS,
): { rows: AssigneeRow[]; totals: StaffCounts } {
  const totals: StaffCounts = { open: 0, today: 0, late: 0 };
  const rows: AssigneeRow[] = [];
  for (const [id, openCount] of open) {
    const counts: StaffCounts = {
      open: openCount,
      today: today.get(id) ?? 0,
      late: late.get(id) ?? 0,
    };
    totals.open += counts.open;
    totals.today += counts.today;
    totals.late += counts.late;
    const assignee = people.get(id);
    if (assignee !== undefined && counts.open > 0) {
      rows.push({ assignee, ...counts });
    }
  }
  rows.sort(
    (a, b) =>
      b.late - a.late ||
      b.open - a.open ||
      a.assignee.name.localeCompare(b.assignee.name) ||
      a.assignee.id.localeCompare(b.assignee.id),
  );
  return { rows: rows.slice(0, max), totals };
}
