import type { AuthUser } from '../common/types/auth-user';
import type {
  ImportEntity,
  PermissionModule,
  Prisma,
} from '../generated/prisma/client';

/** A column an import file may carry (plan 27, 5.7). */
export type ImportColumn = {
  /** Key of the cell in a raw row; the DTO property where there is one. */
  field: string;
  /** The heading the template and the check show ("Email"). */
  label: string;
  /** Other headings that mean the same, matched after trimming and lower-casing. */
  aliases: readonly string[];
  required: boolean;
  /** Labels for a drop-down list on the Excel template. */
  choices?: readonly string[];
};

export type ImportOptions = {
  defaultSourceId?: string;
  ownerId?: string;
  duplicates: 'SKIP' | 'IMPORT';
};

/** One thing wrong with a row. `field` null means the row as a whole. Never holds a cell value. */
export type RowProblem = { field: string | null; message: string };

/** What makes two rows the same record (`label` reads in "Same {label} as row 4"). */
export type DuplicateKey = { key: string; label: string };

/** A row after reading: either problems, or a payload ready for `insert`. */
export type ParsedRow = {
  /** 1-based data row; the heading is row 0. */
  row: number;
  problems: RowProblem[];
  payload: object | null;
  /** The person who will own it; null lets the owning module decide. */
  ownerId: string | null;
  keys: DuplicateKey[];
};

/** Looked up once for a set of rows and handed to `parseRow`. */
export type TargetContext = object;

/**
 * One kind of record an import can add (plan 27, 5.6). `LeadsModule`,
 * `AccountsModule` and `ContactsModule` each implement one and register it
 * with the `ImportRegistry`; the imports module never reads their tables.
 */
export interface ImportTarget {
  entity: ImportEntity;
  module: PermissionModule;
  /** Sheet name and file stem of the template ("Leads"). */
  title: string;
  columns: readonly ImportColumn[];
  /** 400 on the dto field when the options do not suit this import. */
  checkOptions(user: AuthUser, options: ImportOptions): Promise<void>;
  /** Looks up what the rows refer to (sources, people, companies, tags) in a few queries. */
  prepare(
    user: AuthUser,
    options: ImportOptions,
    raws: readonly Record<string, string>[],
  ): Promise<TargetContext>;
  /** One raw row (keyed by column field) to a payload or problems. No writes. */
  parseRow(
    raw: Record<string, string>,
    row: number,
    ctx: TargetContext,
  ): ParsedRow;
  /**
   * Rows that match a stored record in the company (any owner, archived
   * included). Returns the row number and what matched, never a name or id.
   */
  findDuplicates(
    user: AuthUser,
    rows: readonly ParsedRow[],
  ): Promise<Map<number, string>>;
  /** Adds one row through the owning module, inside the batch transaction. */
  insert(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    row: ParsedRow,
    importJobId: string,
  ): Promise<void>;
}
