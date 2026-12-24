import { Prisma } from '../../generated/prisma/client';

export type ExportColumnType =
  | 'text'
  | 'number'
  | 'money'
  | 'date'
  | 'datetime'
  | 'enum'
  | 'phone'
  | 'email';

export type ExportValue =
  string | number | boolean | null | Prisma.Decimal | { day: string } | Date;

export type ExportContext = { timeZone: string };

export interface ExportColumn<Row> {
  key: string;
  label: string;
  type: ExportColumnType;
  defaultOn: boolean;
  currencyKey?: string;
  enumLabels?: readonly string[];
  value: (row: Row, ctx: ExportContext) => ExportValue;
}

/** What the writers need to know about a column. */
export type ExportColumnMeta = Pick<
  ExportColumn<never>,
  'key' | 'label' | 'type' | 'enumLabels'
>;

export type ExportColumnInfo = {
  key: string;
  label: string;
  type: ExportColumnType;
  defaultOn: boolean;
  currencyKey: string | null;
};

export type ExportCount = {
  rows: number;
  max: number;
  columns: ExportColumnInfo[];
};

export type ExportFile = {
  fileName: string;
  contentType: string;
  content: Buffer;
  rows: number;
};

/**
 * The columns to write: the chosen keys (or the defaults), once each, in
 * registry order, plus the currency column of every chosen money column.
 */
export function resolveColumns<Row>(
  registry: readonly ExportColumn<Row>[],
  keys?: readonly string[],
): ExportColumn<Row>[] {
  const chosen = new Set<string>(
    keys === undefined
      ? registry
          .filter((column) => column.defaultOn)
          .map((column) => column.key)
      : keys,
  );
  for (const column of registry) {
    if (
      chosen.has(column.key) &&
      column.type === 'money' &&
      column.currencyKey !== undefined
    ) {
      chosen.add(column.currencyKey);
    }
  }
  return registry.filter((column) => chosen.has(column.key));
}

export function columnInfo<Row>(
  registry: readonly ExportColumn<Row>[],
): ExportColumnInfo[] {
  return registry.map((column) => ({
    key: column.key,
    label: column.label,
    type: column.type,
    defaultOn: column.defaultOn,
    currencyKey: column.currencyKey ?? null,
  }));
}

export const YES_NO_LABELS: readonly string[] = ['Yes', 'No'];

export function yesNo(value: boolean): string {
  return value ? 'Yes' : 'No';
}

/** A DATE value from a stored or listed `YYYY-MM-DD` (or ISO) string. */
export function dayValue(value: string | null): { day: string } | null {
  return value === null ? null : { day: value.slice(0, 10) };
}

/** An instant from a listed ISO string. */
export function instantValue(value: string | null): Date | null {
  return value === null ? null : new Date(value);
}

/** Money from a listed decimal string; never a float. */
export function moneyValue(value: string | null): Prisma.Decimal | null {
  return value === null ? null : new Prisma.Decimal(value);
}
