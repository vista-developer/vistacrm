import * as ExcelJS from 'exceljs';
import { inflateRawSync } from 'node:zlib';
import {
  IMPORT_MAX_COLUMNS,
  IMPORT_MAX_ROWS,
  IMPORT_MAX_UNZIPPED_BYTES,
  IMPORT_MAX_ZIP_ENTRIES,
} from '../constants';
import {
  MSG_NO_HEADER,
  MSG_NO_ROWS,
  MSG_TOO_MANY_COLUMNS,
  SheetReadError,
  type Sheet,
} from './sheet';
import { cellToText } from './xlsx-cell';

export const MSG_XLSX_UNREADABLE =
  'This Excel file could not be read. Save it again as .xlsx and try again';
export const MSG_XLSX_TOO_BIG =
  'This Excel file is too large once opened. Remove unused sheets and rows and try again';

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const ZIP64 = 0xffffffff;

/**
 * Inflates every part of the zip into a counter, never trusting the sizes the
 * zip declares (they can be forged): each part may inflate only to what is
 * left of `IMPORT_MAX_UNZIPPED_BYTES`, so a small file that opens to
 * gigabytes is refused before the workbook is read. Returns the total, or
 * null when the zip cannot be read, or Infinity when it is too big.
 */
export function inflatedSize(buffer: Buffer): number | null {
  const from = Math.max(0, buffer.length - 22 - 0xffff);
  let end = -1;
  for (let i = buffer.length - 22; i >= from; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const entries = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  if (entries === 0xffff || at === ZIP64) return null;
  if (entries > IMPORT_MAX_ZIP_ENTRIES) return Number.POSITIVE_INFINITY;
  let total = 0;
  for (let n = 0; n < entries; n += 1) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== CENTRAL) {
      return null;
    }
    const method = buffer.readUInt16LE(at + 10);
    const packed = buffer.readUInt32LE(at + 20);
    const local = buffer.readUInt32LE(at + 42);
    if (packed === ZIP64 || local === ZIP64) return null;
    at +=
      46 +
      buffer.readUInt16LE(at + 28) +
      buffer.readUInt16LE(at + 30) +
      buffer.readUInt16LE(at + 32);
    if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== LOCAL) {
      return null;
    }
    const start =
      local +
      30 +
      buffer.readUInt16LE(local + 26) +
      buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(
      start,
      Math.min(buffer.length, start + packed),
    );
    const left = IMPORT_MAX_UNZIPPED_BYTES - total;
    if (method === 0) {
      total += data.length;
    } else if (method === 8) {
      try {
        total += inflateRawSync(data, {
          maxOutputLength: Math.max(1, left),
        }).length;
      } catch (error) {
        const code = (error as { code?: unknown } | null)?.code;
        if (code === 'ERR_BUFFER_TOO_LARGE') return Number.POSITIVE_INFINITY;
        return null;
      }
    } else {
      return null;
    }
    if (total > IMPORT_MAX_UNZIPPED_BYTES) return Number.POSITIVE_INFINITY;
  }
  return total;
}

type RawRow = { cells: { col: number; text: string; error: boolean }[] };

function rowCells(row: ExcelJS.Row): RawRow {
  const cells: RawRow['cells'] = [];
  row.eachCell({ includeEmpty: false }, (cell, col) => {
    // A merged area has its value in the top-left cell only.
    if (cell.type === ExcelJS.ValueType.Merge) return;
    const result = cellToText(cell.value, cell.numFmt);
    if ('error' in result) {
      cells.push({ col, text: '', error: true });
    } else {
      cells.push({ col, text: result.text.trim(), error: false });
    }
  });
  return { cells };
}

function hasValue(row: RawRow): boolean {
  return row.cells.some((cell) => cell.error || cell.text !== '');
}

/**
 * Reads the first worksheet of an uploaded `.xlsx` (plan 27, C2.3): the first
 * sheet in the workbook's own order; later sheets (an export's About and
 * Lists) are ignored, and only up to one row more than the limit is kept.
 * The workbook is opened in memory after the zip's inflated size has been
 * checked. Whatever exceljs says is dropped, because its messages can quote
 * file content.
 */
export async function readXlsx(buffer: Buffer): Promise<Sheet> {
  const size = inflatedSize(buffer);
  if (size === null) throw new SheetReadError(MSG_XLSX_UNREADABLE);
  if (size > IMPORT_MAX_UNZIPPED_BYTES) {
    throw new SheetReadError(MSG_XLSX_TOO_BIG);
  }
  let worksheet: ExcelJS.Worksheet | undefined;
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    worksheet = workbook.worksheets[0];
  } catch {
    throw new SheetReadError(MSG_XLSX_UNREADABLE);
  }
  if (worksheet === undefined) throw new SheetReadError(MSG_NO_HEADER);

  const found: { header: RawRow | null } = { header: null };
  const body: RawRow[] = [];
  worksheet.eachRow({ includeEmpty: false }, (row) => {
    if (body.length > IMPORT_MAX_ROWS) return;
    const raw = rowCells(row);
    if (!hasValue(raw)) return;
    if (found.header === null) found.header = raw;
    else body.push(raw);
  });
  const header = found.header;
  if (header === null) throw new SheetReadError(MSG_NO_HEADER);

  const named = header.cells.filter((cell) => cell.text !== '');
  const width = Math.max(0, ...named.map((cell) => cell.col));
  if (width > IMPORT_MAX_COLUMNS) {
    throw new SheetReadError(MSG_TOO_MANY_COLUMNS);
  }
  if (width === 0) throw new SheetReadError(MSG_NO_HEADER);
  const headers: string[] = Array.from({ length: width }, () => '');
  for (const cell of named) headers[cell.col - 1] = cell.text;

  const errorCells: Sheet['errorCells'] = [];
  const rows = body.map((raw, rowIndex): string[] => {
    const last = Math.max(width, ...raw.cells.map((cell) => cell.col));
    const out: string[] = Array.from({ length: last }, () => '');
    for (const cell of raw.cells) {
      out[cell.col - 1] = cell.text;
      if (cell.error) errorCells.push({ row: rowIndex, col: cell.col - 1 });
    }
    return out;
  });
  if (rows.length === 0) throw new SheetReadError(MSG_NO_ROWS);
  return { headers, rows, format: 'XLSX', delimiter: null, errorCells };
}
