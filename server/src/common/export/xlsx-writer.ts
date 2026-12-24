import * as ExcelJS from 'exceljs';
import { PassThrough } from 'node:stream';
import { Prisma } from '../../generated/prisma/client';
import { companyWallClock } from '../company-time';
import { EXPORT_XLSX_TEXT_MAX } from '../constants';
import { isDay } from './export-cells';
import type { ExportColumnMeta, ExportValue } from './export-columns';
import { guardFormula } from './formula-guard';

export type AboutLine = { label: string; value: string };

export type XlsxInput = {
  sheetName: string;
  columns: readonly ExportColumnMeta[];
  rows: readonly (readonly ExportValue[])[];
  about: readonly AboutLine[];
  timeZone: string;
};

const FORMAT_TEXT = '@';
const FORMAT_NUMBER = '0';
const FORMAT_MONEY = '#,##0.00';
const FORMAT_DATE = 'yyyy-mm-dd';
const FORMAT_DATETIME = 'yyyy-mm-dd hh:mm';
const HEADER_FILL = 'FFF2F2F2';
const ABOUT_SHEET = 'About';
const LISTS_SHEET = 'Lists';
const SHEET_NAME_MAX = 31;
const BAD_SHEET_CHARS = /[\][:*?/\\]/g;

/** A sheet name Excel accepts: none of `[ ] : * ? / \`, at most 31 characters. */
export function cleanSheetName(name: string): string {
  const cleaned = name
    .replace(BAD_SHEET_CHARS, '')
    .trim()
    .slice(0, SHEET_NAME_MAX)
    .trim();
  return cleaned === '' ? 'Sheet1' : cleaned;
}

/** `A`, `B`, ... `Z`, `AA` for a 1-based column number. */
export function columnLetter(index: number): string {
  let n = index;
  let out = '';
  while (n > 0) {
    const rest = (n - 1) % 26;
    out = String.fromCharCode(65 + rest) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function cutText(text: string): string {
  return text.length <= EXPORT_XLSX_TEXT_MAX
    ? text
    : `${text.slice(0, EXPORT_XLSX_TEXT_MAX - 1)}…`;
}

function textOf(value: ExportValue): string {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (value instanceof Date) return value.toISOString();
  if (Prisma.Decimal.isDecimal(value)) return value.toFixed(2);
  return isDay(value) ? value.day : '';
}

function dayToDate(day: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return null;
  return new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
}

type SheetCell = { value: ExcelJS.CellValue | undefined; numFmt: string };

function toCell(
  column: ExportColumnMeta,
  value: ExportValue,
  timeZone: string,
): SheetCell {
  if (value === null) return { value: undefined, numFmt: FORMAT_TEXT };
  switch (column.type) {
    case 'text':
    case 'email':
    case 'phone':
      return {
        value: cutText(guardFormula(textOf(value))),
        numFmt: FORMAT_TEXT,
      };
    case 'enum':
      return { value: cutText(textOf(value)), numFmt: FORMAT_TEXT };
    case 'number':
      return {
        value: typeof value === 'number' ? value : Number(textOf(value)),
        numFmt: FORMAT_NUMBER,
      };
    case 'money':
      return {
        value: Prisma.Decimal.isDecimal(value)
          ? Number(value.toFixed(2))
          : Number(new Prisma.Decimal(textOf(value)).toFixed(2)),
        numFmt: FORMAT_MONEY,
      };
    case 'date': {
      const date = isDay(value) ? dayToDate(value.day) : null;
      return date === null
        ? { value: undefined, numFmt: FORMAT_DATE }
        : { value: date, numFmt: FORMAT_DATE };
    }
    case 'datetime': {
      if (value instanceof Date) {
        return {
          value: companyWallClock(value, timeZone),
          numFmt: FORMAT_DATETIME,
        };
      }
      // An all-day follow-up arrives as a DATE.
      const date = isDay(value) ? dayToDate(value.day) : null;
      return date === null
        ? { value: undefined, numFmt: FORMAT_DATETIME }
        : { value: date, numFmt: FORMAT_DATE };
    }
    default: {
      const unreachable: never = column.type;
      return unreachable;
    }
  }
}

function widthOf(
  column: ExportColumnMeta,
  cells: readonly SheetCell[],
): number {
  switch (column.type) {
    case 'text':
    case 'email': {
      let longest = column.label.length;
      for (const cell of cells) {
        if (typeof cell.value === 'string') {
          longest = Math.max(longest, cell.value.length);
        }
      }
      return Math.min(50, Math.max(10, longest + 2));
    }
    case 'phone':
      return 18;
    case 'date':
      return 12;
    case 'datetime':
      return 17;
    case 'money':
      return 14;
    case 'number':
      return 10;
    case 'enum': {
      const longest = Math.max(
        column.label.length,
        ...(column.enumLabels ?? []).map((label) => label.length),
      );
      return Math.min(50, longest + 4);
    }
    default: {
      const unreachable: never = column.type;
      return unreachable;
    }
  }
}

/** The streaming sheet has a validation store that the typings leave out. */
type ValidationHost = {
  dataValidations: {
    add: (address: string, validation: ExcelJS.DataValidation) => void;
  };
};

/**
 * The workbook as one buffer (plan 27, B2.5): the data sheet with a frozen
 * bold header, filters, typed cells and drop-down lists for enums; an About
 * sheet; and a hidden Lists sheet for the enum labels. Built with the
 * streaming writer so each row is released as it is written.
 */
export async function toXlsx(input: XlsxInput): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const sink = new PassThrough();
  sink.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<void>((resolve, reject) => {
    sink.on('end', resolve);
    sink.on('error', reject);
  });
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: sink,
    useStyles: true,
    useSharedStrings: false,
  });
  const sheet = workbook.addWorksheet(cleanSheetName(input.sheetName), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const cellRows = input.rows.map((row) =>
    input.columns.map((column, index) =>
      toCell(column, row[index] ?? null, input.timeZone),
    ),
  );
  sheet.columns = input.columns.map((column, index) => ({
    key: column.key,
    width: widthOf(
      column,
      cellRows.map((row) => row[index] ?? { value: undefined, numFmt: '@' }),
    ),
  }));

  const header = sheet.addRow(input.columns.map((column) => column.label));
  header.eachCell((cell) => {
    cell.numFmt = FORMAT_TEXT;
    cell.font = { bold: true };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: HEADER_FILL },
    };
    cell.border = { bottom: { style: 'thin' } };
  });
  header.commit();

  for (const cells of cellRows) {
    const row = sheet.addRow(cells.map((cell) => cell.value ?? null));
    cells.forEach((cell, index) => {
      row.getCell(index + 1).numFmt = cell.numFmt;
    });
    row.commit();
  }

  const lastRow = input.rows.length + 1;
  if (input.columns.length > 0) {
    sheet.autoFilter = `A1:${columnLetter(input.columns.length)}${lastRow}`;
  }

  // Enum columns: a drop-down over a range on the hidden Lists sheet.
  const enumColumns = input.columns
    .map((column, index) => ({ column, index }))
    .filter(({ column }) => column.type === 'enum');
  if (enumColumns.length > 0 && input.rows.length > 0) {
    const host = sheet as unknown as ValidationHost;
    enumColumns.forEach(({ column, index }, listIndex) => {
      const labels = column.enumLabels ?? [];
      if (labels.length === 0) return;
      const letter = columnLetter(index + 1);
      const listLetter = columnLetter(listIndex + 1);
      host.dataValidations.add(`${letter}2:${letter}${lastRow}`, {
        type: 'list',
        allowBlank: true,
        formulae: [
          `${LISTS_SHEET}!$${listLetter}$1:$${listLetter}$${labels.length}`,
        ],
        showErrorMessage: true,
        errorStyle: 'stop',
        errorTitle: 'Choose from the list',
        error: 'Pick one of the values in the list.',
      });
    });
  }
  sheet.commit();

  const about = workbook.addWorksheet(ABOUT_SHEET);
  about.columns = [{ width: 20 }, { width: 80 }];
  for (const line of input.about) {
    const row = about.addRow([line.label, cutText(guardFormula(line.value))]);
    row.getCell(1).font = { bold: true };
    row.commit();
  }
  about.commit();

  if (enumColumns.length > 0) {
    const lists = workbook.addWorksheet(LISTS_SHEET, { state: 'veryHidden' });
    const depth = Math.max(
      0,
      ...enumColumns.map(({ column }) => column.enumLabels?.length ?? 0),
    );
    for (let i = 0; i < depth; i += 1) {
      const row = lists.addRow(
        enumColumns.map(({ column }) => column.enumLabels?.[i] ?? null),
      );
      row.commit();
    }
    lists.commit();
  }

  await workbook.commit();
  await finished;
  return Buffer.concat(chunks);
}
