import { parseStrokes, strokesPath } from './signature-strokes';

const LINE = [[10, 10, 60, 40, 120, 20]];

describe('parseStrokes', () => {
  it('accepts a drawn signature and returns it as integers', () => {
    expect(parseStrokes(LINE)).toEqual(LINE);
    expect(parseStrokes([[0, 0, 600, 200]])).toEqual([[0, 0, 600, 200]]);
  });

  it('refuses anything that is not a list of strokes', () => {
    for (const bad of [undefined, null, 'x', 5, {}, [], [[]], [5], [[1]]]) {
      expect(parseStrokes(bad)).toBeNull();
    }
  });

  it('refuses an odd number of coordinates', () => {
    expect(parseStrokes([[10, 10, 60]])).toBeNull();
    expect(parseStrokes([[10, 10, 60, 40, 120]])).toBeNull();
  });

  it('refuses decimals, strings, NaN, Infinity and negative numbers', () => {
    expect(parseStrokes([[10, 10, 60.5, 40]])).toBeNull();
    expect(parseStrokes([[10, 10, '60', 40]])).toBeNull();
    expect(parseStrokes([[10, 10, Number.NaN, 40]])).toBeNull();
    expect(parseStrokes([[10, 10, Number.POSITIVE_INFINITY, 40]])).toBeNull();
    expect(parseStrokes([[10, 10, -1, 40]])).toBeNull();
    expect(parseStrokes([[10, 10, 60, null]])).toBeNull();
  });

  it('refuses points outside the 600 x 200 box', () => {
    expect(parseStrokes([[0, 0, 601, 10]])).toBeNull();
    expect(parseStrokes([[0, 0, 100, 201]])).toBeNull();
    expect(parseStrokes([[0, 0, 100, 200]])).not.toBeNull();
  });

  it('refuses a drawing narrower than 40 units', () => {
    expect(parseStrokes([[10, 10, 49, 150]])).toBeNull();
    expect(parseStrokes([[10, 10, 50, 150]])).not.toBeNull();
    expect(parseStrokes([[100, 10, 100, 190]])).toBeNull();
  });

  it('counts the width across all strokes', () => {
    expect(
      parseStrokes([
        [10, 10, 20, 20],
        [60, 10, 70, 20],
      ]),
    ).not.toBeNull();
  });

  it('limits strokes to 60', () => {
    const stroke = [0, 0, 100, 100];
    expect(
      parseStrokes(Array.from({ length: 60 }, () => stroke)),
    ).not.toBeNull();
    expect(parseStrokes(Array.from({ length: 61 }, () => stroke))).toBeNull();
  });

  it('limits one stroke to 2000 numbers and all strokes to 6000', () => {
    const points = (count: number): number[] =>
      Array.from({ length: count }, (_, i) =>
        i % 2 === 0 ? (i / 2) % 601 : 50,
      );
    expect(parseStrokes([points(2000)])).not.toBeNull();
    expect(parseStrokes([points(2002)])).toBeNull();
    expect(
      parseStrokes([points(2000), points(2000), points(2000)]),
    ).not.toBeNull();
    expect(
      parseStrokes([points(2000), points(2000), points(2000), [0, 0]]),
    ).toBeNull();
  });

  it('does not keep unexpected shapes inside a stroke', () => {
    expect(parseStrokes([{ 0: 1, length: 2 }])).toBeNull();
    expect(parseStrokes([[10, 10, 60, 40, [1, 2]]])).toBeNull();
  });
});

describe('strokesPath', () => {
  it('builds M and L commands from integers only', () => {
    expect(strokesPath(LINE)).toBe('M 10 10 L 60 40 L 120 20');
    expect(
      strokesPath([
        [1, 2, 3, 4],
        [5, 6, 7, 8],
      ]),
    ).toBe('M 1 2 L 3 4 M 5 6 L 7 8');
  });

  it('draws a single point as a dot', () => {
    expect(strokesPath([[5, 6]])).toBe('M 5 6 L 5 6');
  });

  it('only ever contains digits, spaces, M and L', () => {
    const strokes = parseStrokes([[0, 0, 300, 100, 600, 200]]);
    expect(strokes).not.toBeNull();
    expect(strokesPath(strokes ?? [])).toMatch(/^[0-9 ML]+$/);
  });
});
