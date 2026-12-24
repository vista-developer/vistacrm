import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ExportLeadsDto } from '../../leads/dto/export-leads.dto';
import { ExportQuotationsDto } from '../../quotations/dto/export-quotations.dto';

const ID = '3f2b8c1e-5a6d-4e7f-8a9b-0c1d2e3f4a5b';

async function problems(
  cls: new () => object,
  plain: Record<string, unknown>,
): Promise<string[]> {
  const instance = plainToInstance(cls, plain);
  const errors = await validate(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
}

describe('export options', () => {
  it('accepts a good request', async () => {
    expect(
      await problems(ExportLeadsDto, {
        format: 'xlsx',
        columns: 'name,email',
        ids: ID,
      }),
    ).toEqual([]);
  });

  it('refuses a bad format, an empty or unknown column list', async () => {
    expect(await problems(ExportLeadsDto, { format: 'pdf' })).toContain(
      'Choose a valid file format',
    );
    expect(await problems(ExportLeadsDto, { columns: '' })).not.toEqual([]);
    expect(await problems(ExportLeadsDto, { columns: 'nope' })).toContain(
      'This column does not exist',
    );
  });

  it('refuses 101 ids and ids that are not UUIDs', async () => {
    const many = Array.from(
      { length: 101 },
      (_, i) => `3f2b8c1e-5a6d-4e7f-8a9b-${String(i).padStart(12, '0')}`,
    ).join(',');
    expect(await problems(ExportLeadsDto, { ids: many })).toContain(
      'Export at most 100 selected rows at a time',
    );
    expect(await problems(ExportLeadsDto, { ids: 'abc' })).toContain(
      'Choose valid rows to export',
    );
  });

  it('does not accept ids on a list without row selection', async () => {
    expect(await problems(ExportQuotationsDto, { ids: ID })).toEqual([
      'These rows cannot be exported one by one',
    ]);
  });
});
