import { IsEmail, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { collapseSpaces } from '../common/transforms';
import {
  assertKeyedOptions,
  constraintMessage,
  given,
  splitTags,
  validateRow,
} from './import-parse';

class SampleDto {
  @Transform(collapseSpaces)
  @IsNotEmpty()
  @MaxLength(10)
  name!: string;

  @IsOptional()
  @IsEmail({}, { message: 'secret says no' })
  email?: string;
}

describe('validateRow', () => {
  const labels = { name: 'Name', email: 'Email' };

  it('passes a good row through the DTO transforms', () => {
    const result = validateRow(SampleDto, { name: '  Sam   Lee ' }, labels, {});
    expect(result.problems).toEqual([]);
    expect(result.dto?.name).toBe('Sam Lee');
  });

  it('reports each problem in plain words on its column', () => {
    const result = validateRow(
      SampleDto,
      { name: undefined, email: 'nope' },
      labels,
      { email: 'mail' },
    );
    expect(result.dto).toBeNull();
    expect(result.problems).toEqual([
      { field: 'name', message: 'Name is required' },
      {
        field: 'mail',
        message: 'Not valid'.replace(
          'Not valid',
          'Enter a valid email address',
        ),
      },
    ]);
  });

  it('never puts a cell value in a message', () => {
    const cells = [
      'x'.repeat(40),
      'person@example.com',
      '=cmd|calc',
      'مرحبا',
      '12345678901234567890',
    ];
    for (const cell of cells) {
      const result = validateRow(
        SampleDto,
        { name: cell, email: cell },
        labels,
        {},
      );
      for (const problem of result.problems) {
        expect(problem.message).not.toContain(cell);
      }
    }
  });
});

describe('constraintMessage', () => {
  it('has words for known rules and a safe fallback', () => {
    expect(constraintMessage('Name', 'maxLength')).toBe('Name is too long');
    expect(constraintMessage('Size', 'isIn')).toBe('Choose a valid size');
    expect(constraintMessage('Name', 'somethingNew')).toBe('Name is not valid');
  });
});

describe('splitTags', () => {
  it('splits on semicolons and commas and drops blanks', () => {
    expect(splitTags('vip; new ,, lead ')).toEqual(['vip', 'new', 'lead']);
    expect(splitTags(' ; ,')).toBeUndefined();
    expect(splitTags('')).toBeUndefined();
  });
});

describe('given', () => {
  it('treats blank text as not given', () => {
    expect(given('  a ')).toBe('a');
    expect(given('  ')).toBeUndefined();
    expect(given(undefined)).toBeUndefined();
  });
});

describe('assertKeyedOptions', () => {
  it('lets companies and contacts skip duplicates with no default source', () => {
    expect(() => assertKeyedOptions({ duplicates: 'SKIP' }, 'x')).not.toThrow();
  });

  it('refuses a default source and adding duplicates', () => {
    expect(() =>
      assertKeyedOptions(
        { duplicates: 'SKIP', defaultSourceId: 'id' },
        'Contacts with the same email',
      ),
    ).toThrow('This field is not used for this import');
    expect(() =>
      assertKeyedOptions(
        { duplicates: 'IMPORT' },
        'Contacts with the same email',
      ),
    ).toThrow('Contacts with the same email are always skipped');
  });
});
