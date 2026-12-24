import { parse } from 'csv-parse';
import { Readable } from 'node:stream';
import {
  IMPORT_MAX_COLUMNS,
  IMPORT_MAX_RECORD_BYTES,
  IMPORT_MAX_ROWS,
} from '../constants';
import {
  MSG_NO_HEADER,
  MSG_NO_ROWS,
  MSG_TOO_MANY_COLUMNS,
  MSG_TOO_MANY_ROWS,
  SheetReadError,
  type Sheet,
} from './sheet';

export const MSG_NOT_UTF8 = 'Save the file as CSV UTF-8 and try again';
const MSG_UNREADABLE =
  'The file could not be read as CSV. Check it and try again';
const MSG_ROW_TOO_LONG = 'A row in the file is too long';
const DELIMITERS = [',', ';', '\t'] as const;

/** UTF-8 text without a leading BOM; anything else is refused. */
export function decodeUtf8(buffer: Buffer): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new SheetReadError(MSG_NOT_UTF8);
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * The first of `,` `;` tab found in the header line outside quotes (Excel in
 * some regions saves with `;`). A header with none is a one-column file and
 * reads with `,`.
 */
export function detectDelimiter(text: string): string {
  let quoted = false;
  for (const char of text) {
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (quoted) continue;
    if (char === '\n' || char === '\r') break;
    if ((DELIMITERS as readonly string[]).includes(char)) return char;
  }
  return ',';
}

function isBlank(row: readonly string[]): boolean {
  return row.every((cell) => cell === '');
}

/**
 * Reads an uploaded CSV (plan 27, 5.11): UTF-8 with or without a BOM, rows of
 * text, parsing stopped once one row more than the limit is seen. Nothing
 * that csv-parse says is passed on, because its messages can quote a cell.
 */
export async function readCsv(buffer: Buffer): Promise<Sheet> {
  const text = decodeUtf8(buffer);
  const delimiter = detectDelimiter(text);
  const parser = parse({
    delimiter,
    bom: false,
    columns: false,
    relax_quotes: false,
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
    max_record_size: IMPORT_MAX_RECORD_BYTES,
  });
  const records: string[][] = [];
  let data = 0;
  try {
    Readable.from([text]).pipe(parser);
    for await (const record of parser) {
      const row = record as string[];
      records.push(row);
      // Only rows with something in them count, so empty-cell rows cannot hide the rest.
      if (records.length > 1 && !isBlank(row)) data += 1;
      if (data > IMPORT_MAX_ROWS) {
        parser.destroy();
        throw new SheetReadError(MSG_TOO_MANY_ROWS);
      }
    }
  } catch (error) {
    parser.destroy();
    if (error instanceof SheetReadError) throw error;
    const code = (error as { code?: unknown } | null)?.code;
    throw new SheetReadError(
      code === 'CSV_MAX_RECORD_SIZE' ? MSG_ROW_TOO_LONG : MSG_UNREADABLE,
    );
  }
  const header = records[0];
  if (header === undefined || isBlank(header)) {
    throw new SheetReadError(MSG_NO_HEADER);
  }
  let last = header.length;
  while (last > 0 && header[last - 1] === '') last -= 1;
  if (last > IMPORT_MAX_COLUMNS) throw new SheetReadError(MSG_TOO_MANY_COLUMNS);
  const rows = records.slice(1).filter((row) => !isBlank(row));
  if (rows.length === 0) throw new SheetReadError(MSG_NO_ROWS);
  return {
    headers: header.slice(0, last),
    rows,
    format: 'CSV',
    delimiter,
    errorCells: [],
  };
}
