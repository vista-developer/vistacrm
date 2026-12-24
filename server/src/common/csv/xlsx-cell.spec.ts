import { cellToText, dateText, isDateFormat, numberText } from './xlsx-cell';

describe('numberText', () => {
  it('writes integers as digits and decimals without an exponent', () => {
    expect(numberText(971501234567)).toBe('971501234567');
    expect(numberText(1.5)).toBe('1.5');
    expect(numberText(0.0000001)).toBe('0.0000001');
    expect(numberText(1e21)).toBe('1000000000000000000000');
    expect(numberText(-12.25)).toBe('-12.25');
  });
});

describe('dateText', () => {
  it('reads the UTC fields and shows a time only when there is one', () => {
    expect(dateText(new Date(Date.UTC(2026, 11, 24)))).toBe('2026-12-24');
    expect(dateText(new Date(Date.UTC(2026, 11, 24, 9, 5)))).toBe(
      '2026-12-24 09:05',
    );
  });
});

describe('isDateFormat', () => {
  it('finds date and time formats and ignores text and bracket parts', () => {
    expect(isDateFormat('yyyy-mm-dd')).toBe(true);
    expect(isDateFormat('dd/mm/yyyy hh:mm')).toBe(true);
    expect(isDateFormat('General')).toBe(false);
    expect(isDateFormat('0.00')).toBe(false);
    expect(isDateFormat('#,##0 "days"')).toBe(false);
    expect(isDateFormat('[Red]0.00')).toBe(false);
  });
});

describe('cellToText', () => {
  it('turns each kind of cell into text', () => {
    expect(cellToText('  as is ')).toEqual({ text: '  as is ' });
    expect(cellToText(42)).toEqual({ text: '42' });
    expect(cellToText(true)).toEqual({ text: 'Yes' });
    expect(cellToText(false)).toEqual({ text: 'No' });
    expect(cellToText(null)).toEqual({ text: '' });
    expect(cellToText(new Date(Date.UTC(2026, 0, 2)))).toEqual({
      text: '2026-01-02',
    });
    expect(cellToText({ richText: [{ text: 'a' }, { text: 'b' }] })).toEqual({
      text: 'ab',
    });
    expect(
      cellToText({ text: 'Site', hyperlink: 'https://example.com' }),
    ).toEqual({ text: 'Site' });
  });

  it('uses the cached result of a formula, and nothing without one', () => {
    expect(cellToText({ formula: 'A1+1', result: 3 })).toEqual({ text: '3' });
    expect(cellToText({ formula: 'A1&"x"', result: 'ax' })).toEqual({
      text: 'ax',
    });
    expect(cellToText({ formula: 'A1+1' })).toEqual({ text: '' });
  });

  it('turns a formula result in a date format into a date', () => {
    expect(cellToText({ formula: 'A1', result: 46380 }, 'yyyy-mm-dd')).toEqual({
      text: '2026-12-24',
    });
  });

  it('reports an Excel error without its text', () => {
    expect(cellToText({ error: '#N/A' })).toEqual({ error: true });
    expect(cellToText({ formula: 'x', result: { error: '#REF!' } })).toEqual({
      error: true,
    });
  });
});
