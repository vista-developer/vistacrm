import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  MoneyReportDto,
  ReportPeriodDto,
  SalesReportDto,
  ServiceWorkReportDto,
} from './dto/report.dto';

const ID = '3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b';

function problems(
  Dto: new () => object,
  input: Record<string, unknown>,
): string[] {
  return validateSync(plainToInstance(Dto, input)).map(
    (error) => error.property,
  );
}

const period = { from: '2026-12-01', to: '2026-12-24' };

describe('ReportPeriodDto', () => {
  it('accepts two company dates', () => {
    expect(problems(ReportPeriodDto, period)).toEqual([]);
  });

  it('requires both dates and refuses text', () => {
    expect(problems(ReportPeriodDto, {})).toEqual(['from', 'to']);
    expect(
      problems(ReportPeriodDto, { from: 'December', to: '2026-12-24' }),
    ).toEqual(['from']);
  });
});

describe.each([
  ['SalesReportDto', SalesReportDto, 'ownerIds'],
  ['MoneyReportDto', MoneyReportDto, 'ownerIds'],
  ['ServiceWorkReportDto', ServiceWorkReportDto, 'assigneeIds'],
] as const)('%s', (_name, Dto, idField) => {
  it('accepts the period with and without ids', () => {
    expect(problems(Dto, period)).toEqual([]);
    expect(problems(Dto, { ...period, [idField]: `${ID},${ID}` })).toEqual([]);
  });

  it('refuses a bad id and more than 50 ids', () => {
    expect(problems(Dto, { ...period, [idField]: 'nope' })).toEqual([idField]);
    const many = Array.from(
      { length: 51 },
      (_, index) =>
        `3f2b8c1e-5a4d-4e6f-9a1b-${String(index).padStart(12, '0')}`,
    ).join(',');
    expect(problems(Dto, { ...period, [idField]: many })).toEqual([idField]);
  });
});

describe('SalesReportDto sources and ServiceWorkReportDto services', () => {
  it('check their own id lists', () => {
    expect(problems(SalesReportDto, { ...period, sourceIds: 'x' })).toEqual([
      'sourceIds',
    ]);
    expect(
      problems(ServiceWorkReportDto, { ...period, serviceIds: 'x' }),
    ).toEqual(['serviceIds']);
    expect(
      problems(ServiceWorkReportDto, { ...period, serviceIds: ID }),
    ).toEqual([]);
  });
});
