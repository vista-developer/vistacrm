import type { AuthUser } from '../common/types/auth-user';
import { ImportEntity, PermissionModule } from '../generated/prisma/client';
import {
  MSG_CELL_ERROR,
  MSG_EXTRA_CELLS,
  collectErrors,
  evaluateRows,
  type SheetRowInput,
} from './import-evaluate';
import type { ImportOptions, ImportTarget, ParsedRow } from './import-target';
import type { ImportRowError } from './imports.types';

const user = { id: 'u1', companyId: 'c1' } as AuthUser;
const mapping = [
  { header: 'Name', field: 'name' },
  { header: 'Email', field: 'email' },
  { header: 'Notes', field: null },
];

/** A target that needs a name and treats the email as the duplicate key. */
function fakeTarget(stored: string[] = []): ImportTarget {
  return {
    entity: ImportEntity.LEADS,
    module: PermissionModule.LEADS,
    title: 'Leads',
    columns: [],
    checkOptions: () => Promise.resolve(),
    prepare: () => Promise.resolve({}),
    parseRow: (raw, row): ParsedRow => {
      if (raw.name === '') {
        return {
          row,
          problems: [{ field: 'name', message: 'Name is required' }],
          payload: null,
          ownerId: null,
          keys: [],
        };
      }
      return {
        row,
        problems: [],
        payload: {},
        ownerId: null,
        keys:
          raw.email === ''
            ? []
            : [{ key: `email:${raw.email}`, label: 'email' }],
      };
    },
    findDuplicates: (_user, rows) => {
      const found = new Map<number, string>();
      for (const row of rows) {
        if (row.keys.some((k) => stored.includes(k.key.slice(6)))) {
          found.set(row.row, 'A lead with this email already exists');
        }
      }
      return Promise.resolve(found);
    },
    insert: () => Promise.resolve(),
  };
}

const row = (
  n: number,
  cells: string[],
  errorCols: number[] = [],
): SheetRowInput => ({ row: n, cells, errorCols });

const options: ImportOptions = { duplicates: 'SKIP' };

describe('evaluateRows', () => {
  it('marks a good row ready', async () => {
    const [first] = await evaluateRows({
      target: fakeTarget(),
      user,
      options,
      mapping,
      rows: [row(1, ['Sam', 's@b.com', ''])],
    });
    expect(first?.kind).toBe('READY');
  });

  it('reports a row problem on the heading as written in the file', async () => {
    const [first] = await evaluateRows({
      target: fakeTarget(),
      user,
      options,
      mapping,
      rows: [row(1, ['', 'x@b.com'])],
    });
    expect(first).toMatchObject({
      kind: 'ERROR',
      errors: [
        { row: 1, column: 'Name', kind: 'ERROR', message: 'Name is required' },
      ],
    });
  });

  it('flags a repeat inside the file against the first row, "Same email as row N"', async () => {
    const result = await evaluateRows({
      target: fakeTarget(),
      user,
      options,
      mapping,
      rows: [
        row(1, ['Sam', 'a@b.com']),
        row(2, ['Lee', 'a@b.com']),
        row(3, ['Kim', 'c@b.com']),
      ],
    });
    expect(result.map((r) => r.kind)).toEqual(['READY', 'DUPLICATE', 'READY']);
    expect(result[1]?.errors[0]).toMatchObject({
      kind: 'DUPLICATE',
      message: 'Same email as row 1',
    });
  });

  it('flags a stored match, and a skipped row does not make later rows duplicates', async () => {
    const result = await evaluateRows({
      target: fakeTarget(['a@b.com']),
      user,
      options,
      mapping,
      rows: [row(1, ['Sam', 'a@b.com']), row(2, ['Lee', 'a@b.com'])],
    });
    expect(result.map((r) => r.kind)).toEqual(['DUPLICATE', 'DUPLICATE']);
    expect(result[1]?.errors[0]?.message).toBe(
      'A lead with this email already exists',
    );
  });

  it('does not count a row with an error as the first of a pair', async () => {
    const result = await evaluateRows({
      target: fakeTarget(),
      user,
      options,
      mapping,
      rows: [row(1, ['', 'a@b.com']), row(2, ['Lee', 'a@b.com'])],
    });
    expect(result.map((r) => r.kind)).toEqual(['ERROR', 'READY']);
  });

  it('adds duplicates when asked to', async () => {
    const result = await evaluateRows({
      target: fakeTarget(['a@b.com']),
      user,
      options: { duplicates: 'IMPORT' },
      mapping,
      rows: [row(1, ['Sam', 'a@b.com']), row(2, ['Lee', 'a@b.com'])],
    });
    expect(result.map((r) => r.kind)).toEqual(['READY', 'READY']);
  });

  it('refuses a row with more cells than the heading', async () => {
    const [first] = await evaluateRows({
      target: fakeTarget(),
      user,
      options,
      mapping,
      rows: [row(1, ['Sam', 'a@b.com', '', 'extra'])],
    });
    expect(first?.errors[0]).toMatchObject({
      column: null,
      message: MSG_EXTRA_CELLS,
    });
  });

  it('reports an Excel error cell on its column, but not in an unused column', async () => {
    const result = await evaluateRows({
      target: fakeTarget(),
      user,
      options,
      mapping,
      rows: [row(1, ['Sam', ''], [0]), row(2, ['Lee', ''], [2])],
    });
    expect(result[0]?.errors[0]).toMatchObject({
      column: 'Name',
      message: MSG_CELL_ERROR,
    });
    expect(result[1]?.kind).toBe('READY');
  });
});

describe('collectErrors', () => {
  const error = (n: number): ImportRowError => ({
    row: n,
    column: null,
    kind: 'ERROR',
    message: 'x',
  });

  it('stops at the cap and says when something was left out', () => {
    const into: ImportRowError[] = [];
    expect(collectErrors(into, [error(1), error(2)], 3)).toBe(false);
    expect(collectErrors(into, [error(3), error(4)], 3)).toBe(true);
    expect(into.map((e) => e.row)).toEqual([1, 2, 3]);
  });
});
