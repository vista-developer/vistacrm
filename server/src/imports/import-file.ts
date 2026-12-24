import { readCsv } from '../common/csv/csv-reader';
import {
  MSG_TOO_MANY_ROWS,
  SheetReadError,
  type Sheet,
  type SheetFormat,
} from '../common/csv/sheet';
import { MSG_XLSX_UNREADABLE, readXlsx } from '../common/csv/xlsx-reader';
import { IMPORT_MAX_ROWS } from '../common/constants';
import type { SheetRowInput } from './import-evaluate';

export const MSG_NO_FILE = 'Choose a CSV or Excel (.xlsx) file';
export const MSG_CHOOSE_FILE = 'Choose a .csv or .xlsx file';
export const MSG_OTHER_FORMAT =
  'Save the file as Excel (.xlsx) or CSV UTF-8 and try again';
export { MSG_TOO_MANY_ROWS };

/** Longest heading kept; the rest is cut. */
const HEADING_MAX = 200;
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function starts(buffer: Buffer, bytes: readonly number[]): boolean {
  return (
    buffer.length >= bytes.length && bytes.every((b, i) => buffer[i] === b)
  );
}

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase();
}

/**
 * The format is decided by content, not by name (plan 27, C2.2): a zip with
 * the `.xlsx` extension is Excel, an old Excel or OpenDocument file or any
 * other zip is refused, and everything else is read as CSV.
 */
export function detectFormat(fileName: string, buffer: Buffer): SheetFormat {
  const ext = extensionOf(fileName);
  if (starts(buffer, ZIP)) {
    if (ext === 'xlsx') return 'XLSX';
    throw new SheetReadError(MSG_OTHER_FORMAT);
  }
  if (starts(buffer, OLE)) {
    // An old .xls, or a password-protected .xlsx (which is stored this way).
    throw new SheetReadError(
      ext === 'xlsx' ? MSG_XLSX_UNREADABLE : MSG_OTHER_FORMAT,
    );
  }
  if (ext === 'xls' || ext === 'xlsm' || ext === 'ods') {
    throw new SheetReadError(MSG_OTHER_FORMAT);
  }
  if (ext === 'xlsx') throw new SheetReadError(MSG_XLSX_UNREADABLE);
  if (ext !== 'csv' && ext !== 'txt' && ext !== '') {
    throw new SheetReadError(MSG_CHOOSE_FILE);
  }
  if (starts(buffer, [0x25, 0x50, 0x44, 0x46])) {
    throw new SheetReadError(MSG_CHOOSE_FILE);
  }
  return 'CSV';
}

/** Reads an uploaded file and enforces the row limit. */
export async function readUpload(
  fileName: string,
  buffer: Buffer,
): Promise<Sheet> {
  const format = detectFormat(fileName, buffer);
  const sheet =
    format === 'XLSX' ? await readXlsx(buffer) : await readCsv(buffer);
  if (sheet.rows.length > IMPORT_MAX_ROWS) {
    throw new SheetReadError(MSG_TOO_MANY_ROWS);
  }
  return {
    ...sheet,
    headers: sheet.headers.map((heading) => heading.slice(0, HEADING_MAX)),
  };
}

/** Data rows numbered from 1, with their Excel error columns. */
export function sheetRows(sheet: Sheet): SheetRowInput[] {
  const errors = new Map<number, number[]>();
  for (const cell of sheet.errorCells) {
    errors.set(cell.row, [...(errors.get(cell.row) ?? []), cell.col]);
  }
  return sheet.rows.map((cells, index) => ({
    row: index + 1,
    cells,
    errorCols: errors.get(index) ?? [],
  }));
}

export function contentTypeOf(format: SheetFormat): string {
  return format === 'XLSX'
    ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : 'text/csv';
}
