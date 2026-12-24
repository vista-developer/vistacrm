import { toCsv } from './csv-writer';

describe('toCsv', () => {
  it('starts with a BOM and ends rows with CRLF', () => {
    const text = toCsv(['A', 'B'], [['1', '2']]).toString('utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text.slice(1)).toBe('A,B\r\n1,2\r\n');
  });

  it('quotes commas, semicolons, quotes and line breaks', () => {
    const text = toCsv(['H'], [['a,b'], ['a;b'], ['say "hi"'], ['x\ny']])
      .toString('utf8')
      .slice(1);
    expect(text).toBe('H\r\n"a,b"\r\n"a;b"\r\n"say ""hi"""\r\n"x\ny"\r\n');
  });

  it('guards cells that could run as a formula, in rows and headers', () => {
    const text = toCsv(['=H'], [['=cmd'], ['+971 50 123 4567']])
      .toString('utf8')
      .slice(1);
    expect(text).toBe("'=H\r\n'=cmd\r\n+971 50 123 4567\r\n");
  });
});
