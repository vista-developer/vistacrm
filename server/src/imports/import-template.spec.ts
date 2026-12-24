import * as ExcelJS from 'exceljs';
import { buildImportTemplate } from './import-template';
import type { ImportColumn } from './import-target';

const COLUMNS: ImportColumn[] = [
  { field: 'name', label: 'Name', aliases: [], required: true },
  { field: 'phone', label: 'Phone', aliases: [], required: false },
  {
    field: 'size',
    label: 'Size',
    aliases: [],
    required: false,
    choices: ['1-10', '11-50'],
  },
];

describe('buildImportTemplate', () => {
  it('writes a CSV with a BOM and the heading row only', async () => {
    const file = await buildImportTemplate('leads', 'Leads', COLUMNS, 'csv');
    expect(file.fileName).toBe('leads-import-template.csv');
    expect(file.rows).toBe(0);
    expect(file.content.toString('utf8')).toBe('\uFEFFName,Phone,Size\r\n');
  });

  it('writes an Excel file with one frozen bold heading row and a list for choices', async () => {
    const file = await buildImportTemplate(
      'accounts',
      'Companies',
      COLUMNS,
      'xlsx',
    );
    expect(file.fileName).toBe('accounts-import-template.xlsx');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file.content as unknown as ExcelJS.Buffer);
    const sheet = workbook.worksheets[0];
    expect(sheet?.name).toBe('Companies');
    expect(workbook.worksheets.map((s) => s.name)).toEqual([
      'Companies',
      'Lists',
    ]);
    expect(sheet?.getRow(1).values).toEqual([
      undefined,
      'Name',
      'Phone',
      'Size',
    ]);
    expect(sheet?.getRow(1).getCell(1).font?.bold).toBe(true);
    expect(sheet?.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(sheet?.getCell('C2').dataValidation).toMatchObject({
      type: 'list',
      formulae: ['Lists!$A$1:$A$2'],
    });
    expect(sheet?.getCell('C5001').dataValidation.type).toBe('list');
    expect(sheet?.getCell('A2').dataValidation).toBeUndefined();
    expect(sheet?.actualRowCount).toBe(1);
  });

  it('adds no Lists sheet when no column has choices', async () => {
    const file = await buildImportTemplate(
      'contacts',
      'Contacts',
      COLUMNS.slice(0, 2),
      'xlsx',
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file.content as unknown as ExcelJS.Buffer);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Contacts']);
  });
});
