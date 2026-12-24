/**
 * What a reader returns for an uploaded file (plan 27, 5.11 and C2.3): the
 * same shape for CSV and Excel, so everything after reading is one code path.
 */
export type SheetFormat = 'CSV' | 'XLSX';

export type Sheet = {
  /** Heading cells as text, trimmed; a blank heading is an empty string. */
  headers: string[];
  /**
   * Data rows as text. A row may be longer than `headers`; extra cells are
   * kept so the check can report them. At most `IMPORT_MAX_ROWS + 1` rows.
   */
  rows: string[][];
  format: SheetFormat;
  /** `,` `;` or a tab for CSV; null for Excel. */
  delimiter: string | null;
  /** 0-based data row and column of Excel cells that hold an error value. */
  errorCells: { row: number; col: number }[];
};

/** A file that cannot be used. The message is plain words and holds no cell value. */
export class SheetReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SheetReadError';
  }
}

export const MSG_NO_HEADER = 'The file has no header row';
export const MSG_NO_ROWS = 'The file has no rows';
export const MSG_TOO_MANY_COLUMNS = 'The file has more than 100 columns';
export const MSG_TOO_MANY_ROWS =
  'The file has more than 5,000 rows. Import at most 5,000 rows at a time.';
