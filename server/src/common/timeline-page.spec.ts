import {
  afterCursor,
  compareKeys,
  encodeCursor,
  mergePage,
  parseCursor,
  type CursorBound,
  type TimelineCursor,
  type TimelineKey,
  type TimelineSource,
} from './timeline-page';

const id = (n: number): string =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (ms: number): Date => new Date(Date.UTC(2026, 11, 17, 10, 0, 0, ms));

function key(source: TimelineSource, ms: number, n: number): TimelineKey {
  return { source, at: at(ms), id: id(n) };
}

/** What a source holds that passes its cursor filter, as the database would. */
function readSource(
  all: TimelineKey[],
  source: TimelineSource,
  cursor: TimelineCursor | null,
  take: number,
): TimelineKey[] {
  const bound: CursorBound | null = afterCursor(source, cursor);
  return all
    .filter((row) => row.source === source)
    .filter((row) => {
      if (bound === null) return true;
      const t = row.at.getTime();
      const b = bound.at.getTime();
      switch (bound.mode) {
        case 'before':
          return t < b;
        case 'upTo':
          return t <= b;
        case 'afterId':
          return t < b || (t === b && row.id > bound.id);
      }
    })
    .sort(compareKeys)
    .slice(0, take);
}

function walk(all: TimelineKey[], limit: number): TimelineKey[][] {
  const pages: TimelineKey[][] = [];
  let cursor: TimelineCursor | null = null;
  for (let guard = 0; guard < 100; guard += 1) {
    const rows = [
      ...readSource(all, 'A', cursor, limit + 1),
      ...readSource(all, 'H', cursor, limit + 1),
    ];
    const { page, next } = mergePage(rows, limit);
    pages.push(page);
    if (next === null) return pages;
    cursor = parseCursor(next);
    expect(cursor).not.toBeNull();
  }
  throw new Error('did not end');
}

describe('cursor', () => {
  it('round-trips', () => {
    const row = key('H', 123, 7);
    const text = encodeCursor(row);
    expect(text).toBe(`2026-12-17T10:00:00.123Z_H_${id(7)}`);
    expect(parseCursor(text)).toEqual({
      at: row.at,
      source: 'H',
      id: id(7),
    });
  });

  it.each([
    '',
    'abc',
    `2026-12-17T10:00:00Z_A_${id(1)}`,
    `2026-12-17T10:00:00.000Z_X_${id(1)}`,
    '2026-12-17T10:00:00.000Z_A_ABCDEF01-0000-4000-8000-000000000001',
    `2026-12-17T10:00:00.000Z_A_not-a-uuid`,
    // Matches the format but is not a real date.
    `2026-02-31T10:00:00.000Z_A_${id(1)}`,
    `2026-13-01T10:00:00.000Z_A_${id(1)}`,
    `2026-12-17T25:00:00.000Z_A_${id(1)}`,
  ])('rejects %p', (text) => {
    expect(parseCursor(text)).toBeNull();
  });
});

describe('afterCursor', () => {
  const t = at(500);
  const onA: TimelineCursor = { at: t, source: 'A', id: id(5) };
  const onH: TimelineCursor = { at: t, source: 'H', id: id(5) };

  it('has no filter on the first page', () => {
    expect(afterCursor('A', null)).toBeNull();
    expect(afterCursor('H', null)).toBeNull();
  });

  it('follows the filter table, cell by cell', () => {
    expect(afterCursor('A', onA)).toEqual({
      mode: 'afterId',
      at: t,
      id: id(5),
    });
    expect(afterCursor('A', onH)).toEqual({ mode: 'before', at: t });
    expect(afterCursor('H', onA)).toEqual({ mode: 'upTo', at: t });
    expect(afterCursor('H', onH)).toEqual({
      mode: 'afterId',
      at: t,
      id: id(5),
    });
  });
});

describe('order and merge', () => {
  it('orders by time descending, activities first on a tie, then id', () => {
    const rows = [
      key('H', 100, 1),
      key('A', 100, 9),
      key('A', 100, 2),
      key('H', 200, 3),
      key('A', 50, 4),
    ];
    const { page } = mergePage(rows, 10);
    expect(
      page.map((row) => `${row.source}${row.at.getUTCMilliseconds()}`),
    ).toEqual(['H200', 'A100', 'A100', 'H100', 'A50']);
    expect(page[1]?.id).toBe(id(2));
    expect(page[2]?.id).toBe(id(9));
  });

  it('gives a null cursor for exactly limit items and one otherwise', () => {
    const rows = [key('A', 3, 1), key('H', 2, 2), key('A', 1, 3)];
    expect(mergePage(rows, 3)).toMatchObject({ next: null });
    expect(mergePage(rows, 2).next).toBe(encodeCursor(key('H', 2, 2)));
    expect(mergePage([], 3)).toEqual({ page: [], next: null });
  });

  it('takes the cursor from the last kept row, not the left-over one', () => {
    const rows = [key('A', 5, 1), key('A', 4, 2), key('A', 3, 3)];
    expect(mergePage(rows, 2).next).toBe(encodeCursor(key('A', 4, 2)));
  });
});

describe('walking a mixed list page by page', () => {
  const all: TimelineKey[] = [];
  // Many equal times, within and across the two sources.
  for (let n = 1; n <= 30; n += 1) {
    all.push(key(n % 3 === 0 ? 'H' : 'A', 100 * Math.ceil(n / 4), n));
  }

  it.each([1, 2, 3, 4, 5, 7, 29, 30, 31])(
    'shows every item once and in order with a page of %i',
    (limit) => {
      const pages = walk(all, limit);
      const flat = pages.flat();
      expect(flat).toHaveLength(all.length);
      expect(new Set(flat.map((row) => `${row.source}${row.id}`)).size).toBe(
        all.length,
      );
      expect(flat).toEqual([...all].sort(compareKeys));
      for (const page of pages.slice(0, -1)) {
        expect(page).toHaveLength(limit);
      }
    },
  );

  it('ends with a null cursor when the last page is exactly full', () => {
    const pages = walk(all, 10);
    expect(pages).toHaveLength(3);
    expect(pages[2]).toHaveLength(10);
  });

  it('survives a page that ends inside a tie', () => {
    const tie: TimelineKey[] = [
      key('A', 100, 1),
      key('A', 100, 2),
      key('H', 100, 3),
      key('H', 100, 4),
      key('A', 90, 5),
    ];
    for (const limit of [1, 2, 3]) {
      expect(walk(tie, limit).flat()).toEqual([...tie].sort(compareKeys));
    }
  });
});
