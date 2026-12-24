import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListPaymentsDto, PaymentFiltersDto } from './dto/list-payments.dto';

function problems(
  input: Record<string, unknown>,
  Dto: new () => object = PaymentFiltersDto,
): { property: string; messages: string[] }[] {
  return validateSync(plainToInstance(Dto, input)).map((error) => ({
    property: error.property,
    messages: Object.values(error.constraints ?? {}),
  }));
}

describe('PaymentFiltersDto', () => {
  it('accepts company dates, currencies and owners', () => {
    expect(
      problems({
        paidFrom: '2026-12-01',
        paidTo: '2026-12-31',
        currencies: 'AED,USD',
        ownerIds: '3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b',
      }),
    ).toEqual([]);
  });

  it('accepts no filters at all', () => {
    expect(problems({})).toEqual([]);
  });

  it('refuses text that is not a date, and a date that is not real, on its own field', () => {
    expect(problems({ paidFrom: 'December' }).map((p) => p.property)).toEqual([
      'paidFrom',
    ]);
    expect(problems({ paidTo: '2026-02-30' }).map((p) => p.property)).toEqual([
      'paidTo',
    ]);
  });

  it('refuses paidTo before paidFrom, on paidTo', () => {
    const result = problems({ paidFrom: '2026-12-10', paidTo: '2026-12-09' });
    expect(result).toEqual([
      {
        property: 'paidTo',
        messages: ['Choose a date on or after the first date'],
      },
    ]);
  });

  it('allows the same day for both', () => {
    expect(problems({ paidFrom: '2026-12-10', paidTo: '2026-12-10' })).toEqual(
      [],
    );
  });

  it('refuses a currency that is not three capital letters', () => {
    expect(problems({ currencies: 'aed' }).map((p) => p.property)).toEqual([
      'currencies',
    ]);
    expect(problems({ currencies: 'AED,USDX' }).map((p) => p.property)).toEqual(
      ['currencies'],
    );
  });

  it('refuses 51 owners and accepts 50', () => {
    const owner = (n: number): string =>
      `3f2b8c1e-5a4d-4e6f-9a1b-${String(n).padStart(12, '0')}`;
    const ids = (count: number): string =>
      Array.from({ length: count }, (_, n) => owner(n)).join(',');
    expect(problems({ ownerIds: ids(50) })).toEqual([]);
    expect(problems({ ownerIds: ids(51) }).map((p) => p.property)).toEqual([
      'ownerIds',
    ]);
  });

  it('refuses a company that is not an id', () => {
    expect(problems({ accountIds: 'acme' }).map((p) => p.property)).toEqual([
      'accountIds',
    ]);
  });

  it('refuses an owner that is not an id', () => {
    expect(problems({ ownerIds: 'me' }).map((p) => p.property)).toEqual([
      'ownerIds',
    ]);
  });
});

describe('ListPaymentsDto', () => {
  it('pages from 1 with 25 rows', () => {
    const dto = plainToInstance(ListPaymentsDto, {});
    expect([dto.page, dto.limit]).toEqual([1, 25]);
  });

  it('refuses page 0 and more than 100 rows', () => {
    expect(
      problems({ page: '0' }, ListPaymentsDto).map((p) => p.property),
    ).toEqual(['page']);
    expect(
      problems({ limit: '101' }, ListPaymentsDto).map((p) => p.property),
    ).toEqual(['limit']);
  });
});
