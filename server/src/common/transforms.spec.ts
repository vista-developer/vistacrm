import { toList } from './transforms';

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
