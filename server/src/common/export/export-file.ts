import { toCsv } from '../csv/csv-writer';
import type { ExportFormat } from '../constants';
import { toCsvCell } from './export-cells';
import type {
  ExportColumnMeta,
  ExportFile,
  ExportValue,
} from './export-columns';
import { toXlsx, type AboutLine } from './xlsx-writer';

export const CSV_CONTENT_TYPE = 'text/csv; charset=utf-8';
export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type BuildExportFileInput = {
  format: ExportFormat;
  stem: string;
  /** Selected rows only: the stem gains `-selected`. */
  selected: boolean;
  sheetName: string;
  columns: readonly ExportColumnMeta[];
  rows: readonly (readonly ExportValue[])[];
  about: readonly AboutLine[];
  timeZone: string;
  /** `YYYY-MM-DD` added to the name; null when the stem already has its dates. */
  companyDate: string | null;
};

/** The finished file, in memory (plan 27, B2.7). */
export async function buildExportFile(
  input: BuildExportFileInput,
): Promise<ExportFile> {
  const base = [
    input.stem + (input.selected ? '-selected' : ''),
    ...(input.companyDate === null ? [] : [input.companyDate]),
  ].join('-');
  if (input.format === 'xlsx') {
    return {
      fileName: `${base}.xlsx`,
      contentType: XLSX_CONTENT_TYPE,
      content: await toXlsx({
        sheetName: input.sheetName,
        columns: input.columns,
        rows: input.rows,
        about: input.about,
        timeZone: input.timeZone,
      }),
      rows: input.rows.length,
    };
  }
  const ctx = { timeZone: input.timeZone };
  return {
    fileName: `${base}.csv`,
    contentType: CSV_CONTENT_TYPE,
    content: toCsv(
      input.columns.map((column) => column.label),
      input.rows.map((row) =>
        input.columns.map((column, index) =>
          toCsvCell(column, row[index] ?? null, ctx),
        ),
      ),
    ),
    rows: input.rows.length,
  };
}
