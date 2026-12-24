/**
 * Follow-ups due in a date range, per assignee (plan 26 A2.12). Pure: the
 * service counts open, late and done follow-ups by assignee with the same
 * fragments as the follow-ups list (`due=OPEN`, `due=LATE`, `view=DONE`, each
 * with `dueFrom`/`dueTo`); this joins them, orders the rows and makes the
 * totals.
 *
 * `due` = `open + done`: every follow-up due in the range that the list's
 * "All" view shows. `done` is the Done view (finished, or cancelled by hand);
 * `open` is status OPEN; `late` is OPEN and due before now. Follow-ups
 * cancelled with their plan are in no figure, as in the list.
 */
import { DASHBOARD_STAFF_ROWS } from '../common/constants';

export type StaffCounts = {
  due: number;
  done: number;
  open: number;
  late: number;
};
export type AssigneeRef = { id: string; name: string; active: boolean };
export type AssigneeRow = { assignee: AssigneeRef } & StaffCounts;

/** Counts of one kind per assignee id. */
export type CountsByAssignee = ReadonlyMap<string, number>;

/**
 * Rows by late (most first), open, due, then name, at most `max`. The totals
 * cover every assignee in reach, not only the rows shown. An assignee with no
 * known name is left out of the rows but counted in the totals.
 */
export function assigneeRows(
  open: CountsByAssignee,
  done: CountsByAssignee,
  late: CountsByAssignee,
  people: ReadonlyMap<string, AssigneeRef>,
  max: number = DASHBOARD_STAFF_ROWS,
): { rows: AssigneeRow[]; totals: StaffCounts } {
  const totals: StaffCounts = { due: 0, done: 0, open: 0, late: 0 };
  const rows: AssigneeRow[] = [];
  const ids = new Set<string>([...open.keys(), ...done.keys()]);
  for (const id of ids) {
    const openCount = open.get(id) ?? 0;
    const doneCount = done.get(id) ?? 0;
    const counts: StaffCounts = {
      due: openCount + doneCount,
      done: doneCount,
      open: openCount,
      late: late.get(id) ?? 0,
    };
    totals.due += counts.due;
    totals.done += counts.done;
    totals.open += counts.open;
    totals.late += counts.late;
    const assignee = people.get(id);
    if (assignee !== undefined && counts.due > 0) {
      rows.push({ assignee, ...counts });
    }
  }
  rows.sort(
    (a, b) =>
      b.late - a.late ||
      b.open - a.open ||
      b.due - a.due ||
      a.assignee.name.localeCompare(b.assignee.name) ||
      a.assignee.id.localeCompare(b.assignee.id),
  );
  return { rows: rows.slice(0, max), totals };
}
