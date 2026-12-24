import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { SearchQueryDto } from './search-query.dto';

function parse(input: Record<string, string>): SearchQueryDto {
  return plainToInstance(SearchQueryDto, input);
}
function problems(input: Record<string, string>): string[] {
  return validateSync(parse(input)).map((error) => error.property);
}

describe('SearchQueryDto', () => {
  it('accepts two characters and defaults the limit to 5', () => {
    expect(problems({ q: 'ab' })).toEqual([]);
    expect(parse({ q: 'ab' }).limit).toBe(5);
  });

  it('refuses one character, and spaces that trim to one', () => {
    expect(problems({ q: 'a' })).toEqual(['q']);
    expect(problems({ q: '  a  ' })).toEqual(['q']);
    expect(problems({})).toEqual(['q']);
  });

  it('refuses 121 characters and accepts 120', () => {
    expect(problems({ q: 'a'.repeat(121) })).toEqual(['q']);
    expect(problems({ q: 'a'.repeat(120) })).toEqual([]);
  });

  it('trims the text', () => {
    expect(parse({ q: '  acme  ' }).q).toBe('acme');
  });

  it('keeps the limit between 1 and 10', () => {
    expect(problems({ q: 'ab', limit: '1' })).toEqual([]);
    expect(problems({ q: 'ab', limit: '10' })).toEqual([]);
    expect(problems({ q: 'ab', limit: '0' })).toEqual(['limit']);
    expect(problems({ q: 'ab', limit: '11' })).toEqual(['limit']);
    expect(problems({ q: 'ab', limit: 'x' })).toEqual(['limit']);
  });
});
