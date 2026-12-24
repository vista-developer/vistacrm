import { unguardFormula } from '../common/export/formula-guard';
import type { ImportColumn } from './import-target';

/** One file column and what it maps to; `field` null = not used. */
export type ColumnMapping = { header: string; field: string | null };

/** A file whose headings cannot be used. The message is shown as it is. */
export class ImportColumnError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportColumnError';
  }
}

/** Case, spaces, hyphens and punctuation do not matter in a heading ("E-mail" is "email"). */
export function normalizeHeading(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Maps the file's headings to the import's columns (plan 27, 5.7). An unknown
 * heading is ignored; a heading matched twice or a missing required column
 * stops the check.
 */
export function mapColumns(
  headers: readonly string[],
  columns: readonly ImportColumn[],
): ColumnMapping[] {
  const byHeading = new Map<string, ImportColumn>();
  for (const column of columns) {
    for (const name of [column.label, ...column.aliases]) {
      byHeading.set(normalizeHeading(name), column);
    }
  }
  const used = new Set<string>();
  const mapping = headers.map((header): ColumnMapping => {
    const column = byHeading.get(normalizeHeading(header));
    if (column === undefined) return { header, field: null };
    if (used.has(column.field)) {
      throw new ImportColumnError(`The column ${column.label} appears twice`);
    }
    used.add(column.field);
    return { header, field: column.field };
  });
  for (const column of columns) {
    if (column.required && !used.has(column.field)) {
      throw new ImportColumnError(`Add a column for ${column.label}`);
    }
  }
  return mapping;
}

/** The text of the used columns of one row, keyed by field, formula guard removed. */
export function rawRow(
  mapping: readonly ColumnMapping[],
  cells: readonly string[],
): Record<string, string> {
  const raw: Record<string, string> = {};
  mapping.forEach((column, index) => {
    if (column.field === null) return;
    raw[column.field] = unguardFormula((cells[index] ?? '').trim());
  });
  return raw;
}

/** Whether a row holds a value to the right of the last heading. */
export function hasExtraCells(
  mapping: readonly ColumnMapping[],
  cells: readonly string[],
): boolean {
  return cells.slice(mapping.length).some((cell) => cell.trim() !== '');
}

/** "Not used" headings, in file order, for the check screen. */
export function labelOf(
  field: string | null,
  columns: readonly ImportColumn[],
): string | null {
  if (field === null) return null;
  return columns.find((column) => column.field === field)?.label ?? null;
}
