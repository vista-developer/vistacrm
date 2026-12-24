import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../common/types/auth-user';
import { ReportExportService } from './report-export.service';
import { SALES_TABLES, bindTable } from './report-export.columns';
import type { SalesReport } from './reports.types';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

const owner = { id: 'u1', name: 'Asha' };

function leadsReport(won: number | null): SalesReport {
  return {
    from: '2026-12-01',
    to: '2026-12-24',
    leads: {
      byOwner: [
        {
          owner,
          received: 4,
          atc: 1,
          contacted: 1,
          qualified: 1,
          converted: 2,
          closed: 0,
          won,
        },
      ],
      bySource: [],
    },
    closedDeals: null,
    openDeals: null,
  } as unknown as SalesReport;
}

function user(modules: string[]): AuthUser {
  const flags = (on: boolean): Record<string, unknown> => ({
    view: on,
    export: on,
    scope: 'COMPANY',
  });
  return {
    id: 'actor',
    companyId: 'c1',
    name: 'Sam',
    company: { id: 'c1', name: 'Firm', timezone: 'Asia/Dubai' },
    companyRole: { systemRole: null },
    permissions: new Proxy(
      {},
      { get: (_t, key: string) => flags(modules.includes(key)) },
    ),
  } as unknown as AuthUser;
}

function build(report: SalesReport) {
  const audit = { recordExport: jest.fn(() => Promise.resolve()) };
  const reports = { sales: jest.fn(() => Promise.resolve(report)) };
  const service = new ReportExportService(
    reports as never,
    audit as never,
    { namesByIds: jest.fn(() => Promise.resolve(new Map())) } as never,
    { namesByIds: jest.fn(() => Promise.resolve(new Map())) } as never,
    { namesByIds: jest.fn(() => Promise.resolve(new Map())) } as never,
  );
  return { service, audit };
}

const QUERY = {
  from: '2026-12-01',
  to: '2026-12-24',
  table: 'leads-by-staff',
};

describe('report table registries', () => {
  it('leaves Won empty when Deals View is missing, never 0', () => {
    const table = bindTable(SALES_TABLES['leads-by-staff'], leadsReport(null));
    const values = table?.values(['staff', 'won'], { timeZone: 'UTC' });
    expect(values).toEqual([['Asha', null]]);
  });

  it('is null for a part of the report the reader cannot see', () => {
    expect(bindTable(SALES_TABLES['lost-reasons'], leadsReport(1))).toBeNull();
  });
});

describe('ReportExportService', () => {
  it('answers 403 on both routes when the table is hidden', async () => {
    const { service } = build(leadsReport(1));
    const query = { ...QUERY, table: 'lost-reasons' };
    await expect(
      service.countSales(user(['REPORTS']), query as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.exportSales(user(['REPORTS']), query as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses a column that belongs to another table', async () => {
    const { service } = build(leadsReport(1));
    await expect(
      service.exportSales(user(['REPORTS']), {
        ...QUERY,
        columns: ['reason'],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('counts without writing an audit row', async () => {
    const { service, audit } = build(leadsReport(1));
    const count = await service.countSales(user(['REPORTS']), QUERY);
    expect(count.rows).toBe(1);
    expect(audit.recordExport).not.toHaveBeenCalled();
  });

  it('writes one audit row with the table and no values', async () => {
    const { service, audit } = build(leadsReport(1));
    const file = await service.exportSales(user(['REPORTS']), {
      ...QUERY,
      columns: ['staff', 'received'],
    });
    expect(file.fileName).toBe(
      'report-sales-leads-by-staff-2026-12-01-2026-12-24.csv',
    );
    expect(audit.recordExport).toHaveBeenCalledTimes(1);
    const calls = audit.recordExport.mock.calls as unknown as [
      unknown,
      Record<string, unknown>,
    ][];
    expect(calls[0]?.[1]).toMatchObject({
      list: 'REPORT_SALES',
      table: 'leads-by-staff',
      columns: ['staff', 'received'],
      selection: null,
    });
    expect(JSON.stringify(calls[0]?.[1])).not.toContain('Asha');
  });
});
