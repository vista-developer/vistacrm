import * as ExcelJS from 'exceljs';
import { deflateRawSync } from 'node:zlib';
import { IMPORT_MAX_ROWS, IMPORT_MAX_UNZIPPED_BYTES } from '../constants';
import { toXlsx } from '../export/xlsx-writer';
import { detectFormat, readUpload } from '../../imports/import-file';
import { SheetReadError } from './sheet';
import { readXlsx, inflatedSize } from './xlsx-reader';

async function book(
  fill: (workbook: ExcelJS.Workbook) => void,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  fill(workbook);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

describe('readXlsx', () => {
  it('reads only the first sheet', async () => {
    const buffer = await book((wb) => {
      wb.addWorksheet('Leads').addRows([['Name'], ['Sam']]);
      wb.addWorksheet('About').addRows([['Exported'], ['today']]);
    });
    const sheet = await readXlsx(buffer);
    expect(sheet.headers).toEqual(['Name']);
    expect(sheet.rows).toEqual([['Sam']]);
    expect(sheet.format).toBe('XLSX');
    expect(sheet.delimiter).toBeNull();
  });

  it('finds the heading row after empty rows and skips empty data rows', async () => {
    const buffer = await book((wb) => {
      const ws = wb.addWorksheet('Data');
      ws.getCell('A3').value = 'Name';
      ws.getCell('B3').value = 'Email';
      ws.getCell('A4').value = 'Sam';
      ws.getCell('B4').value = 's@b.com';
      ws.getCell('A7').value = 'Lee';
    });
    const sheet = await readXlsx(buffer);
    expect(sheet.headers).toEqual(['Name', 'Email']);
    expect(sheet.rows).toEqual([
      ['Sam', 's@b.com'],
      ['Lee', ''],
    ]);
  });

  it('turns every kind of cell into its text', async () => {
    const buffer = await book((wb) => {
      const ws = wb.addWorksheet('Data');
      ws.addRow(['n', 'd', 'dt', 'b', 'rt', 'h', 'f', 'f0', 'e', 'p']);
      const row = ws.addRow([]);
      row.getCell(1).value = 1.5;
      row.getCell(2).value = new Date(Date.UTC(2026, 11, 24));
      row.getCell(2).numFmt = 'yyyy-mm-dd';
      row.getCell(3).value = new Date(Date.UTC(2026, 11, 24, 9, 30));
      row.getCell(3).numFmt = 'yyyy-mm-dd hh:mm';
      row.getCell(4).value = true;
      row.getCell(5).value = { richText: [{ text: 'a' }, { text: 'b' }] };
      row.getCell(6).value = { text: 'Site', hyperlink: 'https://example.com' };
      row.getCell(7).value = { formula: '1+1', result: 2 };
      row.getCell(8).value = { formula: '1+1' };
      row.getCell(9).value = { error: '#N/A' };
      row.getCell(10).value = 971501234567;
    });
    const sheet = await readXlsx(buffer);
    expect(sheet.rows).toEqual([
      [
        '1.5',
        '2026-12-24',
        '2026-12-24 09:30',
        'Yes',
        'ab',
        'Site',
        '2',
        '',
        '',
        '971501234567',
      ],
    ]);
    expect(sheet.errorCells).toEqual([{ row: 0, col: 8 }]);
  });

  it('gives the top-left cell of a merged area only', async () => {
    const buffer = await book((wb) => {
      const ws = wb.addWorksheet('Data');
      ws.addRows([
        ['Name', 'Note'],
        ['Sam', 'x'],
      ]);
      ws.mergeCells('B2:B3');
    });
    const sheet = await readXlsx(buffer);
    expect(sheet.rows[0]).toEqual(['Sam', 'x']);
  });

  it('keeps cells to the right of the last heading', async () => {
    const buffer = await book((wb) => {
      const ws = wb.addWorksheet('Data');
      ws.addRows([['Name'], ['Sam', 'extra']]);
    });
    expect((await readXlsx(buffer)).rows).toEqual([['Sam', 'extra']]);
  });

  it('refuses more than 100 columns', async () => {
    const buffer = await book((wb) => {
      const ws = wb.addWorksheet('Data');
      ws.addRow(Array.from({ length: 101 }, (_v, i) => `c${i}`));
      ws.addRow(['x']);
    });
    await expect(readXlsx(buffer)).rejects.toThrow(
      'The file has more than 100 columns',
    );
  });

  it('answers no header row for an empty first sheet and no rows for a heading only', async () => {
    const empty = await book((wb) => {
      wb.addWorksheet('Data');
    });
    await expect(readXlsx(empty)).rejects.toThrow('The file has no header row');
    const heading = await book((wb) => {
      wb.addWorksheet('Data').addRow(['Name']);
    });
    await expect(readXlsx(heading)).rejects.toThrow('The file has no rows');
  });

  it('refuses a file that is not a workbook', async () => {
    const damaged = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('not really a zip file'),
    ]);
    await expect(readXlsx(damaged)).rejects.toThrow(
      'This Excel file could not be read. Save it again as .xlsx and try again',
    );
  });

  it('reads a file made by the export writer back to the same values', async () => {
    const buffer = await toXlsx({
      sheetName: 'Leads',
      columns: [
        { key: 'name', label: 'Name', type: 'text' },
        { key: 'phone', label: 'Phone', type: 'phone' },
        { key: 'note', label: 'Requirement', type: 'text' },
      ],
      rows: [
        ['Sam', '+971 50 123 4567', '=SUM(1)'],
        ['أحمد', null, '@name'],
      ],
      about: [{ label: 'Exported', value: 'today' }],
      timeZone: 'Asia/Dubai',
    });
    const sheet = await readXlsx(buffer);
    expect(sheet.headers).toEqual(['Name', 'Phone', 'Requirement']);
    // The export's leading quote is still there; the import strips it (5.7).
    expect(sheet.rows).toEqual([
      ['Sam', '+971 50 123 4567', "'=SUM(1)"],
      ['أحمد', '', "'@name"],
    ]);
  });
});

describe('readUpload', () => {
  it('refuses a sheet of more than 5,000 rows', async () => {
    const buffer = await book((wb) => {
      const ws = wb.addWorksheet('Data');
      ws.addRow(['Name']);
      for (let i = 0; i < IMPORT_MAX_ROWS + 1; i += 1) ws.addRow([`r${i}`]);
    });
    await expect(readUpload('big.xlsx', buffer)).rejects.toThrow(
      'The file has more than 5,000 rows. Import at most 5,000 rows at a time.',
    );
  });

  it('reads a CSV by content', async () => {
    const sheet = await readUpload('leads.csv', Buffer.from('Name\nSam'));
    expect(sheet.format).toBe('CSV');
  });
});

describe('detectFormat', () => {
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]);
  const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const other = 'Save the file as Excel (.xlsx) or CSV UTF-8 and try again';

  it('reads a zip named .xlsx as Excel', () => {
    expect(detectFormat('a.XLSX', zip)).toBe('XLSX');
  });

  it('refuses old Excel, macro and OpenDocument files and other zips', () => {
    expect(() => detectFormat('a.xls', ole)).toThrow(other);
    expect(() => detectFormat('a.xlsm', zip)).toThrow(other);
    expect(() => detectFormat('a.ods', zip)).toThrow(other);
    expect(() => detectFormat('a.zip', zip)).toThrow(other);
    expect(() => detectFormat('a.xls', Buffer.from('plain'))).toThrow(other);
  });

  it('says an .xlsx that is not a zip could not be read', () => {
    const unreadable = 'This Excel file could not be read';
    expect(() => detectFormat('a.xlsx', ole)).toThrow(unreadable);
    expect(() => detectFormat('a.xlsx', Buffer.from('plain'))).toThrow(
      unreadable,
    );
  });

  it('asks for a CSV or Excel file for any other type, such as a PDF', () => {
    const choose = 'Choose a .csv or .xlsx file';
    expect(() => detectFormat('a.pdf', Buffer.from('%PDF-1.7'))).toThrow(
      choose,
    );
    expect(() => detectFormat('a.docx', Buffer.from('hello'))).toThrow(choose);
    expect(() => detectFormat('renamed.csv', Buffer.from('%PDF-1.7'))).toThrow(
      choose,
    );
  });

  it('reads anything else as CSV', () => {
    expect(detectFormat('a.csv', Buffer.from('Name'))).toBe('CSV');
    expect(detectFormat('data', Buffer.from('Name'))).toBe('CSV');
    expect(() => detectFormat('a.csv', zip)).toThrow(SheetReadError);
  });
});

/** A one-part zip whose declared sizes are whatever the test says. */
function zipOf(raw: Buffer, declared: number): Buffer {
  const data = deflateRawSync(raw);
  const name = Buffer.from('xl/big.xml');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(declared, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(declared, 24);
  central.writeUInt16LE(name.length, 28);
  const body = Buffer.concat([local, name, data]);
  const directory = Buffer.concat([central, name]);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(body.length, 16);
  return Buffer.concat([body, directory, eocd]);
}

describe('inflatedSize', () => {
  it('refuses a zip that declares a small size but inflates past the limit', async () => {
    const forged = zipOf(Buffer.alloc(IMPORT_MAX_UNZIPPED_BYTES + 1024), 10);
    expect(forged.length).toBeLessThan(200_000);
    expect(inflatedSize(forged)).toBe(Number.POSITIVE_INFINITY);
    await expect(readXlsx(forged)).rejects.toThrow(
      'This Excel file is too large once opened',
    );
  });

  it('counts what a part really inflates to, not what it declares', () => {
    expect(inflatedSize(zipOf(Buffer.alloc(5000), 1))).toBe(5000);
  });

  it('adds up what the parts inflate to without inflating them', async () => {
    const buffer = await book((wb) => {
      wb.addWorksheet('Data').addRows([['Name'], ['Sam']]);
    });
    const size = inflatedSize(buffer);
    expect(size).not.toBeNull();
    expect(size).toBeGreaterThan(500);
    expect(size).toBeLessThan(IMPORT_MAX_UNZIPPED_BYTES);
  });

  it('gives null for bytes that are not a zip', () => {
    expect(inflatedSize(Buffer.from('not a zip at all, just text'))).toBeNull();
  });
});
