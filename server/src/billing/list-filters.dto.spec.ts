import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListBillingCyclesDto } from './dto/list-billing-cycles.dto';
import {
  ListTaxInvoicesDto,
  TaxInvoiceFiltersDto,
} from './dto/list-tax-invoices.dto';

const ID = '3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b';

function problems(
  Dto: new () => object,
  input: Record<string, unknown>,
): { property: string; messages: string[] }[] {
  return validateSync(plainToInstance(Dto, input)).map((error) => ({
    property: error.property,
    messages: Object.values(error.constraints ?? {}),
  }));
}

describe('billing list: ageing buckets and currencies (plan 26 B)', () => {
  it('accepts the four late buckets beside the old values', () => {
    expect(
      problems(ListBillingCyclesDto, {
        due: 'OVERDUE,NEXT_30_DAYS,LATER,LATE_1_30,LATE_31_60,LATE_61_90,LATE_OVER_90',
      }),
    ).toEqual([]);
  });

  it('refuses a bucket that does not exist', () => {
    expect(
      problems(ListBillingCyclesDto, { due: 'LATE_91_120' }).map(
        (p) => p.property,
      ),
    ).toEqual(['due']);
    expect(
      problems(ListBillingCyclesDto, { due: 'LATE_91_120' })[0]?.messages,
    ).toContain('Choose a valid due date filter');
  });

  it('accepts currency codes and refuses anything else', () => {
    expect(problems(ListBillingCyclesDto, { currencies: 'AED,USD' })).toEqual(
      [],
    );
    expect(
      problems(ListBillingCyclesDto, { currencies: 'aed' }).map(
        (p) => p.property,
      ),
    ).toEqual(['currencies']);
  });

  it('refuses more than 50 currencies', () => {
    const many = Array.from(
      { length: 51 },
      (_, index) =>
        `A${String.fromCharCode(65 + (index % 26))}${String.fromCharCode(65 + Math.floor(index / 26))}`,
    ).join(',');
    expect(
      problems(ListBillingCyclesDto, { currencies: many }).map(
        (p) => p.property,
      ),
    ).toEqual(['currencies']);
  });

  it('keeps the company filter', () => {
    expect(problems(ListBillingCyclesDto, { accountIds: ID })).toEqual([]);
    expect(
      problems(ListBillingCyclesDto, { accountIds: 'x' }).map(
        (p) => p.property,
      ),
    ).toEqual(['accountIds']);
  });
});

describe('TaxInvoiceFiltersDto', () => {
  it('accepts dates, currencies, owners and companies', () => {
    expect(
      problems(TaxInvoiceFiltersDto, {
        issuedFrom: '2026-12-01',
        issuedTo: '2026-12-31',
        currencies: 'AED',
        ownerIds: ID,
        accountIds: ID,
      }),
    ).toEqual([]);
    expect(problems(TaxInvoiceFiltersDto, {})).toEqual([]);
  });

  it('refuses a date that is not real, on its own field', () => {
    expect(
      problems(TaxInvoiceFiltersDto, { issuedFrom: '2026-02-30' }).map(
        (p) => p.property,
      ),
    ).toEqual(['issuedFrom']);
  });

  it('refuses issuedTo before issuedFrom, on issuedTo', () => {
    expect(
      problems(TaxInvoiceFiltersDto, {
        issuedFrom: '2026-12-10',
        issuedTo: '2026-12-09',
      }),
    ).toEqual([
      {
        property: 'issuedTo',
        messages: ['Choose a date on or after the first date'],
      },
    ]);
  });

  it('refuses bad ids and currencies', () => {
    expect(
      problems(TaxInvoiceFiltersDto, {
        ownerIds: 'x',
        currencies: 'dirham',
      }).map((p) => p.property),
    ).toEqual(['currencies', 'ownerIds']);
  });
});

describe('ListTaxInvoicesDto paging', () => {
  it('defaults to page 1 of 25 and caps the page size at 100', () => {
    const dto = plainToInstance(ListTaxInvoicesDto, {});
    expect(dto.page).toBe(1);
    expect(dto.limit).toBe(25);
    expect(problems(ListTaxInvoicesDto, { limit: '101' })).toHaveLength(1);
    expect(problems(ListTaxInvoicesDto, { page: '0' })).toHaveLength(1);
  });
});
