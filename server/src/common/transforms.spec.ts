import { normalizeSignatureText, toList } from './transforms';

const run = (value: unknown): unknown => toList({ value });

describe('toList', () => {
  it('splits, trims and de-duplicates', () => {
    expect(run(' a, b ,a,,c ')).toEqual(['a', 'b', 'c']);
  });

  it('merges repeated params', () => {
    expect(run(['a,b', 'b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('treats nothing left as absent', () => {
    expect(run('')).toBeUndefined();
    expect(run(' , ,')).toBeUndefined();
    expect(run([])).toBeUndefined();
    expect(run(undefined)).toBeUndefined();
  });

  it('leaves non-string input for validation', () => {
    const obj = { a: 1 };
    expect(run(obj)).toBe(obj);
    expect(run(['a', 1])).toEqual(['a', 1]);
  });
});

describe('normalizeSignatureText', () => {
  it('turns line breaks and tabs into plain ones', () => {
    expect(normalizeSignatureText('a\r\nb\rc\td')).toBe('a\nb\nc d');
  });

  it('removes zero-width and direction characters', () => {
    expect(normalizeSignatureText('a\u200bb\u202ec\u2066d\ufeff')).toBe('abcd');
  });

  it('trims line ends and blank edges', () => {
    expect(normalizeSignatureText('\n\n  a  \nb   \n\n')).toBe('  a\nb');
  });

  it('keeps at most one blank line in a row', () => {
    expect(normalizeSignatureText('a\n\n\n\nb')).toBe('a\n\nb');
  });

  it('turns nothing into null', () => {
    expect(normalizeSignatureText('')).toBeNull();
    expect(normalizeSignatureText(' \n\t\n ')).toBeNull();
  });
});
