/**
 * Paging of a timeline that merges two sources (plan 14, 5.4): activities (`A`,
 * by occurredAt) and audit rows (`H`, by createdAt). Pure; the services only
 * turn the bounds into Prisma filters.
 *
 * Order: time descending; on a tie `A` before `H`; then id ascending. Both
 * sources store milliseconds, so a JS date holds them exactly.
 */

export type TimelineSource = 'A' | 'H';

export type TimelineCursor = {
  at: Date;
  source: TimelineSource;
  id: string;
};

/** Anything with a place in the merged order. */
export type TimelineKey = {
  source: TimelineSource;
  at: Date;
  id: string;
};

/**
 * What one source must read, relative to the cursor:
 * - `before`: time < `at`
 * - `upTo`: time <= `at`
 * - `afterId`: time < `at`, or time = `at` and id > `id`
 */
export type CursorBound =
  | { mode: 'before'; at: Date }
  | { mode: 'upTo'; at: Date }
  | { mode: 'afterId'; at: Date; id: string };

/** The format of a cursor. The client treats it as opaque. */
export const CURSOR_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z_[AH]_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function encodeCursor(key: TimelineKey): string {
  return `${key.at.toISOString()}_${key.source}_${key.id}`;
}

/** Null when the text is not a cursor this module wrote. */
export function parseCursor(text: string): TimelineCursor | null {
  if (!CURSOR_PATTERN.test(text)) return null;
  const [iso, source, id] = text.split('_');
  if (iso === undefined || id === undefined) return null;
  const at = new Date(iso);
  // A real date: 2026-02-31 would parse to March.
  if (Number.isNaN(at.getTime()) || at.toISOString() !== iso) return null;
  if (source !== 'A' && source !== 'H') return null;
  return { at, source, id };
}

/** The filter of `source` for a cursor; null for the first page. */
export function afterCursor(
  source: TimelineSource,
  cursor: TimelineCursor | null,
): CursorBound | null {
  if (cursor === null) return null;
  if (source === cursor.source) {
    return { mode: 'afterId', at: cursor.at, id: cursor.id };
  }
  // An activity comes before an audit row of the same time.
  return source === 'A'
    ? { mode: 'before', at: cursor.at }
    : { mode: 'upTo', at: cursor.at };
}

/** Descending time, `A` before `H`, then ascending id. */
export function compareKeys(a: TimelineKey, b: TimelineKey): number {
  const byTime = b.at.getTime() - a.at.getTime();
  if (byTime !== 0) return byTime;
  if (a.source !== b.source) return a.source === 'A' ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * Merges rows already read from both sources (`limit + 1` each, in order) and
 * keeps the first `limit`. `next` comes from the last kept row when anything
 * was left over, otherwise null.
 */
export function mergePage<T extends TimelineKey>(
  rows: readonly T[],
  limit: number,
): { page: T[]; next: string | null } {
  const sorted = [...rows].sort(compareKeys);
  const page = sorted.slice(0, limit);
  const last = page[page.length - 1];
  const next =
    sorted.length > limit && last !== undefined ? encodeCursor(last) : null;
  return { page, next };
}
