import type * as ExcelJS from 'exceljs';

/** A cell turned into text, or marked as an Excel error value. */
export type CellText = { text: string } | { error: true };

const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;
const DATE_LETTERS = /[ymdhs]/i;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** `YYYY-MM-DD`, or `YYYY-MM-DD HH:mm` with a time part; read from the UTC fields. */
export function dateText(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  const day = `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  const hasTime =
    date.getUTCHours() !== 0 ||
    date.getUTCMinutes() !== 0 ||
    date.getUTCSeconds() !== 0 ||
    date.getUTCMilliseconds() !== 0;
  return hasTime
    ? `${day} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`
    : day;
}

/** Integers as digits; other numbers as the shortest decimal, never with an exponent. */
export function numberText(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (Number.isInteger(n))
    return n.toLocaleString('en-US', {
      useGrouping: false,
      maximumFractionDigits: 0,
    });
  return n.toLocaleString('en-US', {
    useGrouping: false,
    maximumFractionDigits: 20,
  });
}

/** Whether a number format shows a date or time (quoted text and `[...]` parts ignored). */
export function isDateFormat(numFmt: string | undefined): boolean {
  if (numFmt === undefined || numFmt === '' || numFmt === 'General') {
    return false;
  }
  const bare = numFmt.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '');
  return DATE_LETTERS.test(bare);
}

function serialToDate(serial: number): Date {
  return new Date(EXCEL_EPOCH_MS + Math.round(serial * DAY_MS));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * One Excel cell as text (plan 27, C2.3). Pure. Strings stay as they are,
 * numbers lose any exponent, dates read from the UTC fields (Excel dates have
 * no time zone), booleans are Yes or No, rich text and hyperlinks give their
 * text, a formula gives its cached result, and an error value is reported
 * without its text.
 */
export function cellToText(
  value: ExcelJS.CellValue,
  numFmt?: string,
): CellText {
  if (value === null || value === undefined) return { text: '' };
  if (typeof value === 'string') return { text: value };
  if (typeof value === 'number') {
    return {
      text: isDateFormat(numFmt)
        ? dateText(serialToDate(value))
        : numberText(value),
    };
  }
  if (typeof value === 'boolean') return { text: value ? 'Yes' : 'No' };
  if (value instanceof Date) return { text: dateText(value) };
  if (!isRecord(value)) return { text: '' };
  if ('error' in value) return { error: true };
  if ('richText' in value && Array.isArray(value.richText)) {
    const runs = value.richText as { text?: unknown }[];
    return {
      text: runs
        .map((run) => (typeof run.text === 'string' ? run.text : ''))
        .join(''),
    };
  }
  if ('formula' in value || 'sharedFormula' in value) {
    const result = (value as { result?: ExcelJS.CellValue }).result;
    return cellToText(result, numFmt);
  }
  if ('hyperlink' in value && typeof value.text === 'string') {
    return { text: value.text };
  }
  return { text: '' };
}
