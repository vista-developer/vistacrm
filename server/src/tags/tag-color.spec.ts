import { toTagColor, toTagRef } from './tag-color';

describe('toTagColor', () => {
  it('keeps palette keys and turns anything else into null', () => {
    expect(toTagColor('blue')).toBe('blue');
    expect(toTagColor('green')).toBe('green');
    expect(toTagColor('#ff0000')).toBeNull();
    expect(toTagColor('Blue')).toBeNull();
    expect(toTagColor(null)).toBeNull();
    expect(toTagColor(undefined)).toBeNull();
    expect(toTagColor(3)).toBeNull();
  });

  it('cleans the colour of a tag reference', () => {
    expect(toTagRef({ id: 'a', name: 'VAT', color: 'pink' })).toEqual({
      id: 'a',
      name: 'VAT',
      color: null,
    });
  });
});
