import { IMPORT_MAX_ROWS } from '../constants';
import { decodeUtf8, detectDelimiter, readCsv } from './csv-reader';
import { SheetReadError } from './sheet';

const bytes = (text: string): Buffer => Buffer.from(text, 'utf8');

describe('detectDelimiter', () => {
  it('takes the first of comma, semicolon and tab in the header line', () => {
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe(',');
    expect(detectDelimiter('a;b;c\n1,2,3')).toBe(';');
    expect(detectDelimiter('a\tb\tc\n1;2;3')).toBe('\t');
  });

  it('ignores delimiters inside quotes and later lines', () => {
    expect(detectDelimiter('"a,b";c\n1,2')).toBe(';');
    expect(detectDelimiter('name\n1,2')).toBe(',');
  });
});

describe('decodeUtf8', () => {
  it('drops a BOM', () => {
    expect(decodeUtf8(Buffer.from('\uFEFFName', 'utf8'))).toBe('Name');
  });

  it('refuses bytes that are not UTF-8', () => {
    expect(() => decodeUtf8(Buffer.from([0xff, 0xfe, 0x41, 0x80]))).toThrow(
      'Save the file as CSV UTF-8 and try again',
    );
  });
});

describe('readCsv', () => {
  it('reads headings and rows, with a BOM and Arabic text', async () => {
    const sheet = await readCsv(
      bytes('\uFEFFName,Email\nأحمد,a@b.com\nSam,s@b.com'),
    );
    expect(sheet.headers).toEqual(['Name', 'Email']);
    expect(sheet.rows).toEqual([
      ['أحمد', 'a@b.com'],
      ['Sam', 's@b.com'],
    ]);
    expect(sheet.format).toBe('CSV');
    expect(sheet.delimiter).toBe(',');
  });

  it('reads semicolon and tab files', async () => {
    expect((await readCsv(bytes('A;B\n1;2'))).rows).toEqual([['1', '2']]);
    expect((await readCsv(bytes('A\tB\n1\t2'))).delimiter).toBe('\t');
  });

  it('keeps newlines and quotes inside a quoted cell', async () => {
    const sheet = await readCsv(
      bytes('Name,Note\n"Sam","line one\nline ""two"""'),
    );
    expect(sheet.rows).toEqual([['Sam', 'line one\nline "two"']]);
  });

  it('trims cells and skips empty lines and empty rows', async () => {
    const sheet = await readCsv(bytes('Name,Email\n\n  Sam  , s@b.com \n,\n'));
    expect(sheet.rows).toEqual([['Sam', 's@b.com']]);
  });

  it('keeps cells beyond the heading so the check can report them', async () => {
    const sheet = await readCsv(bytes('Name\nSam,extra'));
    expect(sheet.rows).toEqual([['Sam', 'extra']]);
  });

  it('answers no header and no rows in plain words', async () => {
    await expect(readCsv(bytes(''))).rejects.toThrow(
      'The file has no header row',
    );
    await expect(readCsv(bytes('Name,Email\n'))).rejects.toThrow(
      'The file has no rows',
    );
  });

  it('counts only rows with something in them, so empty-cell rows cannot hide dropped rows', async () => {
    const lines = ['Name,Email'];
    for (let i = 0; i < 3000; i += 1) lines.push(',');
    for (let i = 0; i < IMPORT_MAX_ROWS + 1; i += 1) lines.push(`r${i},`);
    await expect(readCsv(bytes(lines.join('\n')))).rejects.toThrow(
      'The file has more than 5,000 rows',
    );
  });

  it('refuses more than 100 columns', async () => {
    const head = Array.from({ length: 101 }, (_v, i) => `c${i}`).join(',');
    await expect(readCsv(bytes(`${head}\nx`))).rejects.toThrow(
      'The file has more than 100 columns',
    );
  });

  it('refuses a file with more rows than the limit', async () => {
    const lines = ['Name'];
    for (let i = 0; i < IMPORT_MAX_ROWS + 50; i += 1) lines.push(`row ${i}`);
    await expect(readCsv(bytes(lines.join('\n')))).rejects.toThrow('more than');
  });

  it('never repeats file content in an error', async () => {
    const bad = bytes('Name\n"unterminated secret-value');
    await expect(readCsv(bad)).rejects.toBeInstanceOf(SheetReadError);
    await expect(readCsv(bad)).rejects.not.toThrow(/secret-value/);
  });
});
