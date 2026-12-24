import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateImportDto } from './create-import.dto';
import { ImportTemplateDto } from './import-template.dto';
import { ListImportsDto } from './list-imports.dto';

const ID = '4f1d9c1e-0b8a-4b5e-8f6a-2f3c7d9e1a10';

function check<T extends object>(
  type: new () => T,
  plain: Record<string, unknown>,
): { dto: T; problems: string[] } {
  const dto = plainToInstance(type, plain);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return { dto, problems: errors.map((e) => e.property) };
}

describe('CreateImportDto', () => {
  it('accepts no fields and treats blank form fields as not sent', () => {
    expect(check(CreateImportDto, {}).problems).toEqual([]);
    const blank = check(CreateImportDto, {
      defaultSourceId: '',
      ownerId: ' ',
      duplicates: '',
    });
    expect(blank.problems).toEqual([]);
    expect(blank.dto.defaultSourceId).toBeUndefined();
    expect(blank.dto.duplicates).toBeUndefined();
  });

  it('lower-cases ids and accepts only SKIP or IMPORT', () => {
    const ok = check(CreateImportDto, {
      defaultSourceId: ID.toUpperCase(),
      duplicates: 'IMPORT',
    });
    expect(ok.problems).toEqual([]);
    expect(ok.dto.defaultSourceId).toBe(ID);
    expect(check(CreateImportDto, { duplicates: 'ALL' }).problems).toEqual([
      'duplicates',
    ]);
    expect(check(CreateImportDto, { ownerId: 'nobody' }).problems).toEqual([
      'ownerId',
    ]);
  });

  it('refuses fields it does not know, such as a company or status', () => {
    expect(check(CreateImportDto, { companyId: ID }).problems).toEqual([
      'companyId',
    ]);
  });
});

describe('ImportTemplateDto', () => {
  it('defaults to csv and accepts xlsx only besides it', () => {
    expect(check(ImportTemplateDto, {}).dto.format).toBe('csv');
    expect(check(ImportTemplateDto, { format: 'xlsx' }).problems).toEqual([]);
    expect(check(ImportTemplateDto, { format: 'xls' }).problems).toEqual([
      'format',
    ]);
  });
});

describe('ListImportsDto', () => {
  it('defaults the page and keeps the limit within 100', () => {
    const dto = check(ListImportsDto, {}).dto;
    expect([dto.page, dto.limit]).toEqual([1, 25]);
    expect(check(ListImportsDto, { limit: '101' }).problems).toEqual(['limit']);
    expect(check(ListImportsDto, { page: '0' }).problems).toEqual(['page']);
  });

  it('reads comma lists and refuses unknown values', () => {
    const ok = check(ListImportsDto, {
      entities: 'LEADS,CONTACTS',
      statuses: ['RUNNING', 'FAILED'],
      createdByIds: ID,
    });
    expect(ok.problems).toEqual([]);
    expect(ok.dto.entities).toEqual(['LEADS', 'CONTACTS']);
    expect(check(ListImportsDto, { statuses: 'DONE' }).problems).toEqual([
      'statuses',
    ]);
    expect(check(ListImportsDto, { createdByIds: 'me' }).problems).toEqual([
      'createdByIds',
    ]);
  });
});
