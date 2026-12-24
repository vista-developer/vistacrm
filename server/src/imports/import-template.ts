import * as ExcelJS from 'exceljs';
import { PassThrough } from 'node:stream';
import { toCsv } from '../common/csv/csv-writer';
import { IMPORT_MAX_ROWS, type ExportFormat } from '../common/constants';
import type { ExportFile } from '../common/export/export-columns';
import {
  CSV_CONTENT_TYPE,
  XLSX_CONTENT_TYPE,
} from '../common/export/export-file';
import { cleanSheetName, columnLetter } from '../common/export/xlsx-writer';
import type { ImportColumn } from './import-target';

const FORMAT_TEXT = '@';
const HEADER_FILL = 'FFF2F2F2';
const LISTS_SHEET = 'Lists';

/** The validation store the typings leave out (as in the export writer). */
type ValidationHost = {
  dataValidations: {
    add: (address: string, validation: ExcelJS.DataValidation) => void;
  };
};

async function xlsxTemplate(
  title: string,
  columns: readonly ImportColumn[],
): Promise<Buffer> {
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
  const sheet = workbook.addWorksheet(cleanSheetName(title), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = columns.map((column) => ({
    key: column.field,
    width: Math.min(40, Math.max(14, column.label.length + 4)),
    // Phone numbers and other text stay text when somebody types into them.
    style: { numFmt: FORMAT_TEXT },
  }));
  const header = sheet.addRow(columns.map((column) => column.label));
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

  const lists = columns
    .map((column, index) => ({ column, index }))
    .filter(({ column }) => (column.choices?.length ?? 0) > 0);
  const host = sheet as unknown as ValidationHost;
  lists.forEach(({ column, index }, listIndex) => {
    const labels = column.choices ?? [];
    const letter = columnLetter(index + 1);
    const listLetter = columnLetter(listIndex + 1);
    host.dataValidations.add(`${letter}2:${letter}${IMPORT_MAX_ROWS + 1}`, {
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
  sheet.commit();

  if (lists.length > 0) {
    const sheetLists = workbook.addWorksheet(LISTS_SHEET, {
      state: 'veryHidden',
    });
    const depth = Math.max(
      0,
      ...lists.map(({ column }) => column.choices?.length ?? 0),
    );
    for (let i = 0; i < depth; i += 1) {
      const row = sheetLists.addRow(
        lists.map(({ column }) => column.choices?.[i] ?? null),
      );
      row.commit();
    }
    sheetLists.commit();
  }
  await workbook.commit();
  await finished;
  return Buffer.concat(chunks);
}

/**
 * The empty file people fill in (plan 27, 4 Part C and C2.2): only the
 * heading row, as CSV (with a BOM) or as Excel with a frozen bold heading,
 * text format on every column and drop-down lists where the import has
 * fixed choices. No data, so nothing is audited.
 */
export async function buildImportTemplate(
  stem: string,
  title: string,
  columns: readonly ImportColumn[],
  format: ExportFormat,
): Promise<ExportFile> {
  if (format === 'xlsx') {
    return {
      fileName: `${stem}-import-template.xlsx`,
      contentType: XLSX_CONTENT_TYPE,
      content: await xlsxTemplate(title, columns),
      rows: 0,
    };
  }
  return {
    fileName: `${stem}-import-template.csv`,
    contentType: CSV_CONTENT_TYPE,
    content: toCsv(
      columns.map((column) => column.label),
      [],
    ),
    rows: 0,
  };
}
