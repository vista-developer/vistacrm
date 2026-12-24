import * as ExcelJS from 'exceljs';
import { Prisma } from '../../generated/prisma/client';
import { cleanSheetName, columnLetter, toXlsx } from './xlsx-writer';

async function read(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  return workbook;
}

const columns = [
  { key: 'name', label: 'Name', type: 'text' as const },
  { key: 'phone', label: 'Phone', type: 'phone' as const },
  { key: 'amount', label: 'Amount', type: 'money' as const },
  { key: 'due', label: 'Due', type: 'date' as const },
  { key: 'at', label: 'At', type: 'datetime' as const },
  {
    key: 'status',
    label: 'Status',
    type: 'enum' as const,
    enumLabels: ['New', 'Won'],
  },
];

describe('toXlsx', () => {
  it('writes a frozen bold header, typed cells and an About sheet', async () => {
    const buffer = await toXlsx({
      sheetName: 'Leads',
      columns,
      rows: [
        [
          '=cmd',
          '+971501234567',
          new Prisma.Decimal('1299.5'),
          { day: '2026-12-24' },
          new Date('2026-12-24T20:30:00Z'),
          'New',
        ],
      ],
      about: [
        { label: 'List', value: 'Leads' },
        { label: 'Exported by', value: 'Sam Staff' },
      ],
      timeZone: 'Asia/Dubai',
    });
    const workbook = await read(buffer);
    const sheet = workbook.getWorksheet('Leads');
    expect(sheet).toBeDefined();
    if (sheet === undefined) return;
    expect(sheet.views[0]?.state).toBe('frozen');
    expect(sheet.getCell('A1').font?.bold).toBe(true);
    expect(sheet.getCell('A2').value).toBe("'=cmd");
    expect(sheet.getCell('B2').value).toBe('+971501234567');
    expect(sheet.getCell('B2').numFmt).toBe('@');
    expect(sheet.getCell('C2').value).toBe(1299.5);
    expect(sheet.getCell('C2').numFmt).toBe('#,##0.00');
    expect(sheet.getCell('D2').numFmt).toBe('yyyy-mm-dd');
    const due = sheet.getCell('D2').value;
    expect(due instanceof Date && due.toISOString().slice(0, 10)).toBe(
      '2026-12-24',
    );
    const at = sheet.getCell('E2').value;
    expect(at instanceof Date && at.toISOString().slice(0, 16)).toBe(
      '2026-12-25T00:30',
    );
    const about = workbook.getWorksheet('About');
    expect(about?.getCell('B2').value).toBe('Sam Staff');
    const lists = workbook.getWorksheet('Lists');
    expect(lists?.state).toBe('veryHidden');
  });

  it('cuts text longer than a cell can hold', async () => {
    const buffer = await toXlsx({
      sheetName: 'S',
      columns: [{ key: 'a', label: 'A', type: 'text' }],
      rows: [['x'.repeat(40_000)]],
      about: [],
      timeZone: 'UTC',
    });
    const sheet = (await read(buffer)).getWorksheet('S');
    const value = sheet?.getCell('A2').value;
    expect(typeof value === 'string' && value.length).toBe(32_767);
  });
});

describe('cleanSheetName', () => {
  it('removes characters Excel refuses and cuts to 31', () => {
    expect(cleanSheetName('a/b[c]:d*e?f\\g')).toBe('abcdefg');
    expect(cleanSheetName('x'.repeat(50)).length).toBe(31);
    expect(cleanSheetName('///')).toBe('Sheet1');
  });
});

describe('columnLetter', () => {
  it('counts like a spreadsheet', () => {
    expect([1, 26, 27, 52, 53].map(columnLetter)).toEqual([
      'A',
      'Z',
      'AA',
      'AZ',
      'BA',
    ]);
  });
});
