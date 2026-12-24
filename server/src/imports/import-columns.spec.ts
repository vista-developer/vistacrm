import {
  ImportColumnError,
  hasExtraCells,
  labelOf,
  mapColumns,
  normalizeHeading,
  rawRow,
} from './import-columns';
import type { ImportColumn } from './import-target';

const COLUMNS: ImportColumn[] = [
  { field: 'name', label: 'Name', aliases: ['full name'], required: true },
  { field: 'email', label: 'Email', aliases: [], required: false },
  { field: 'phone', label: 'Phone', aliases: ['mobile'], required: false },
];

describe('normalizeHeading', () => {
  it('ignores case, edge spaces and repeated spaces', () => {
    expect(normalizeHeading('  Full   NAME ')).toBe('full name');
    expect(normalizeHeading('E-mail Address')).toBe('email address');
    expect(normalizeHeading('Phone no.')).toBe('phone no');
  });
});

describe('mapColumns', () => {
  it('matches headings and aliases and ignores unknown ones', () => {
    expect(
      mapColumns(['FULL NAME', ' email ', 'Status', 'Mobile'], COLUMNS),
    ).toEqual([
      { header: 'FULL NAME', field: 'name' },
      { header: ' email ', field: 'email' },
      { header: 'Status', field: null },
      { header: 'Mobile', field: 'phone' },
    ]);
  });

  it('treats a blank heading as an ignored column', () => {
    expect(mapColumns(['Name', ''], COLUMNS)[1]).toEqual({
      header: '',
      field: null,
    });
  });

  it('refuses a column that appears twice', () => {
    expect(() => mapColumns(['Name', 'Full name'], COLUMNS)).toThrow(
      new ImportColumnError('The column Name appears twice'),
    );
  });

  it('asks for a missing required column', () => {
    expect(() => mapColumns(['Email'], COLUMNS)).toThrow(
      'Add a column for Name',
    );
  });
});

describe('rawRow', () => {
  const mapping = mapColumns(['Name', 'Skip', 'Email'], COLUMNS);

  it('keeps the used columns, trims, and removes the export guard quote', () => {
    expect(rawRow(mapping, [' =Sam ', 'x', '  a@b.com '])).toEqual({
      name: '=Sam',
      email: 'a@b.com',
    });
    expect(rawRow(mapping, ["'=Sam", 'x'])).toEqual({
      name: '=Sam',
      email: '',
    });
  });

  it('reads missing cells as empty', () => {
    expect(rawRow(mapping, ['Sam'])).toEqual({ name: 'Sam', email: '' });
  });
});

describe('hasExtraCells', () => {
  const mapping = mapColumns(['Name'], COLUMNS);
  it('only counts a value to the right of the last heading', () => {
    expect(hasExtraCells(mapping, ['Sam', ''])).toBe(false);
    expect(hasExtraCells(mapping, ['Sam', ' x '])).toBe(true);
  });
});

describe('labelOf', () => {
  it('gives the import heading, or null for an unused column', () => {
    expect(labelOf('email', COLUMNS)).toBe('Email');
    expect(labelOf(null, COLUMNS)).toBeNull();
  });
});
