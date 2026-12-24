import type { AuthUser } from '../common/types/auth-user';
import { hasExtraCells, rawRow, type ColumnMapping } from './import-columns';
import type { ImportOptions, ImportTarget, ParsedRow } from './import-target';
import type { ImportRowError } from './imports.types';

export const MSG_EXTRA_CELLS = 'This row has more cells than the header';
export const MSG_CELL_ERROR = 'This cell has an Excel error';

/** One data row as read from the file. */
export type SheetRowInput = {
  /** 1-based data row. */
  row: number;
  cells: string[];
  /** 0-based columns that hold an Excel error value. */
  errorCols: number[];
};

export type EvaluatedRow =
  | { row: number; kind: 'READY'; parsed: ParsedRow; errors: [] }
  | { row: number; kind: 'ERROR'; parsed: null; errors: ImportRowError[] }
  | { row: number; kind: 'DUPLICATE'; parsed: null; errors: ImportRowError[] };

function headerOf(
  mapping: readonly ColumnMapping[],
  field: string | null,
): string | null {
  if (field === null) return null;
  return mapping.find((column) => column.field === field)?.header ?? null;
}

/**
 * Checks rows without writing anything (plan 27, 5.9): each row's own
 * problems first, then rows that repeat an earlier row of the same file, then
 * rows that match a stored record. The same code runs for the check and, per
 * batch, again at run time, because data may have changed in between.
 */
export async function evaluateRows(input: {
  target: ImportTarget;
  user: AuthUser;
  options: ImportOptions;
  mapping: readonly ColumnMapping[];
  rows: readonly SheetRowInput[];
}): Promise<EvaluatedRow[]> {
  const { target, user, options, mapping } = input;
  const early = new Map<number, ImportRowError[]>();
  const usable: { row: number; raw: Record<string, string> }[] = [];
  for (const item of input.rows) {
    const errors: ImportRowError[] = [];
    if (hasExtraCells(mapping, item.cells)) {
      errors.push({
        row: item.row,
        column: null,
        kind: 'ERROR',
        message: MSG_EXTRA_CELLS,
      });
    }
    for (const col of item.errorCols) {
      const column = mapping[col];
      if (column === undefined || column.field === null) continue;
      errors.push({
        row: item.row,
        column: column.header,
        kind: 'ERROR',
        message: MSG_CELL_ERROR,
      });
    }
    if (errors.length > 0) early.set(item.row, errors);
    else usable.push({ row: item.row, raw: rawRow(mapping, item.cells) });
  }

  const ctx = await target.prepare(
    user,
    options,
    usable.map((item) => item.raw),
  );
  const parsedByRow = new Map<number, ParsedRow>();
  for (const item of usable) {
    const parsed = target.parseRow(item.raw, item.row, ctx);
    if (parsed.problems.length > 0) {
      early.set(
        item.row,
        parsed.problems.map((problem): ImportRowError => ({
          row: item.row,
          column: headerOf(mapping, problem.field),
          kind: 'ERROR',
          message: problem.message,
        })),
      );
    } else {
      parsedByRow.set(item.row, parsed);
    }
  }

  const duplicates = new Map<number, string>();
  if (options.duplicates === 'SKIP' && parsedByRow.size > 0) {
    const stored = await target.findDuplicates(user, [...parsedByRow.values()]);
    for (const [row, message] of stored) duplicates.set(row, message);
    const seen = new Map<string, number>();
    for (const [row, parsed] of parsedByRow) {
      if (duplicates.has(row)) continue;
      const earlier = parsed.keys.find((key) => seen.has(key.key));
      if (earlier !== undefined) {
        duplicates.set(
          row,
          `Same ${earlier.label} as row ${seen.get(earlier.key) ?? 0}`,
        );
        continue;
      }
      for (const key of parsed.keys) seen.set(key.key, row);
    }
  }

  return input.rows.map((item): EvaluatedRow => {
    const errors = early.get(item.row);
    if (errors !== undefined) {
      return { row: item.row, kind: 'ERROR', parsed: null, errors };
    }
    const duplicate = duplicates.get(item.row);
    if (duplicate !== undefined) {
      return {
        row: item.row,
        kind: 'DUPLICATE',
        parsed: null,
        errors: [
          {
            row: item.row,
            column: null,
            kind: 'DUPLICATE',
            message: duplicate,
          },
        ],
      };
    }
    const parsed = parsedByRow.get(item.row);
    if (parsed === undefined) {
      // Cannot happen: every usable row is parsed. Fail the row, never add it.
      return {
        row: item.row,
        kind: 'ERROR',
        parsed: null,
        errors: [
          {
            row: item.row,
            column: null,
            kind: 'ERROR',
            message: 'This row could not be read',
          },
        ],
      };
    }
    return { row: item.row, kind: 'READY', parsed, errors: [] };
  });
}

/** Adds errors up to the cap and says whether any were left out. */
export function collectErrors(
  into: ImportRowError[],
  more: readonly ImportRowError[],
  max: number,
): boolean {
  let truncated = false;
  for (const error of more) {
    if (into.length < max) into.push(error);
    else truncated = true;
  }
  return truncated;
}
