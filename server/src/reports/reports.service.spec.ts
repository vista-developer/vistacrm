import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PermissionModule } from '../generated/prisma/client';
import type { PermissionScope } from '../generated/prisma/client';
import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { ReportsService } from './reports.service';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

const ME = 'user-me';
const PERIOD = { from: '2026-12-01', to: '2026-12-24' };

function entry(view: boolean, scope: PermissionScope): PermissionEntry {
  return {
    view,
    create: false,
    edit: false,
    delete: false,
    import: false,
    export: false,
    assign: false,
    send: false,
    configure: false,
    scope,
  };
}

function userWith(
  grants: Partial<Record<PermissionModule, PermissionScope>>,
): AuthUser {
  const permissions = Object.fromEntries(
    Object.values(PermissionModule).map((module) => [
      module,
      entry(grants[module] !== undefined, grants[module] ?? 'OWN'),
    ]),
  ) as AuthUser['permissions'];
  return {
    id: ME,
    companyId: 'c1',
    email: 'me@example.test',
    name: 'Me',
    teamId: null,
    reportingManagerId: null,
    sessionId: 's',
    company: { id: 'c1', name: 'Firm', timezone: 'Asia/Dubai' },
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
    isSuperAdmin: false,
    permissions,
    managedTeamIds: [],
    teamScopeUserIds: [ME, 'u2'],
  };
}

const ALL: Partial<Record<PermissionModule, PermissionScope>> = {
  REPORTS: 'COMPANY',
  LEADS: 'COMPANY',
  DEALS: 'COMPANY',
  BILLING: 'COMPANY',
  CLIENT_SERVICES: 'COMPANY',
};

const counts = {
  due: 0,
  onTime: 0,
  doneLate: 0,
  skipped: 0,
  open: 0,
  lateNow: 0,
  onTimeRate: null,
};

function build() {
  const mocks = {
    leads: {
      report: jest.fn(() =>
        Promise.resolve({
          funnel: {
            added: 1,
            contacted: 0,
            qualified: 0,
            converted: 0,
            won: 0,
          },
          alsoCounted: { stillNew: 1, attempted: 0, unqualified: 0, junk: 0 },
          byOwner: [],
          ownerTotals: {},
          bySource: [],
        }),
      ),
    },
    deals: {
      defaultStages: jest.fn(() => Promise.resolve([])),
      closedSummary: jest.fn(() =>
        Promise.resolve({
          won: { deals: 0, withoutAmount: 0, byCurrency: [] },
          lost: { deals: 0, byReason: [] },
          winRate: null,
          byOwner: [],
          wonStageId: 'w',
          lostStageId: 'l',
        }),
      ),
      pipelineSummary: jest.fn(() =>
        Promise.resolve({
          openDeals: 3,
          awaitingPayment: 1,
          withoutAmount: 0,
          byCurrency: [],
          openStageIds: ['a'],
          awaitingPaymentStageId: 'a',
          byStage: [],
          wonStageId: 'w',
        }),
      ),
    },
    cycles: {
      ageing: jest.fn(() => Promise.resolve({ byCurrency: [], topOwing: [] })),
    },
    payments: {
      receivedByDay: jest.fn(() => Promise.resolve([])),
      testCount: jest.fn(() => Promise.resolve(2)),
      receivedByDeal: jest.fn(() =>
        Promise.resolve({ windows: [[], []], deals: new Map() }),
      ),
    },
    taxInvoices: { invoicedByDay: jest.fn(() => Promise.resolve([])) },
    work: {
      outcomes: jest.fn(() =>
        Promise.resolve({
          today: '2026-12-24',
          totals: counts,
          months: [{ month: '2026-12', ...counts, due: 4 }],
          byService: [],
          byPerson: [],
        }),
      ),
    },
    settings: {
      currencies: jest.fn(() => Promise.resolve({ default: 'AED' })),
    },
  };
  const service = new ReportsService(
    mocks.leads as never,
    mocks.deals as never,
    mocks.cycles as never,
    mocks.payments as never,
    mocks.taxInvoices as never,
    mocks.work as never,
    mocks.settings as never,
  );
  return { service, mocks };
}

describe('ReportsService', () => {
  it('holds no database access', () => {
    const { service } = build();
    expect(Object.keys(service)).not.toContain('prisma');
    expect(ReportsService.length).toBe(7);
  });

  describe('sales', () => {
    it('is 403 without Leads and Deals View', async () => {
      const { service, mocks } = build();
      await expect(
        service.sales(userWith({ REPORTS: 'COMPANY' }), PERIOD),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mocks.leads.report).not.toHaveBeenCalled();
    });

    it('leaves a part null without its own View, never zero', async () => {
      const { service, mocks } = build();
      const noDeals = await service.sales(
        userWith({ REPORTS: 'COMPANY', LEADS: 'COMPANY' }),
        PERIOD,
      );
      expect(noDeals.leads).not.toBeNull();
      expect(noDeals.closedDeals).toBeNull();
      expect(noDeals.openDeals).toBeNull();
      expect(mocks.deals.closedSummary).not.toHaveBeenCalled();
      const noLeads = await service.sales(
        userWith({ REPORTS: 'COMPANY', DEALS: 'COMPANY' }),
        PERIOD,
      );
      expect(noLeads.leads).toBeNull();
      expect(noLeads.closedDeals).not.toBeNull();
      expect(noLeads.openDeals?.openDeals).toBe(3);
    });

    it('passes the Reports scope, the staff ids and the sources to every owning read', async () => {
      const { service, mocks } = build();
      const ids = ['3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b'];
      await service.sales(userWith(ALL), {
        ...PERIOD,
        ownerIds: ids,
        sourceIds: ['s1'],
      });
      expect(mocks.leads.report).toHaveBeenCalledWith(
        expect.anything(),
        PERIOD,
        { alsoScope: 'REPORTS', ownerIds: ids, sourceIds: ['s1'] },
      );
      expect(mocks.deals.closedSummary).toHaveBeenCalledWith(
        expect.anything(),
        PERIOD,
        expect.objectContaining({ alsoScope: 'REPORTS', ownerIds: ids }),
      );
      const [, pipeline] = mocks.deals.pipelineSummary.mock
        .calls[0] as unknown as [unknown, Record<string, unknown>];
      expect(pipeline).toMatchObject({ alsoScope: 'REPORTS', ownerIds: ids });
    });

    it('does not filter by source for the deal parts', async () => {
      const { service, mocks } = build();
      await service.sales(userWith(ALL), { ...PERIOD, sourceIds: ['s1'] });
      const [, , closed] = mocks.deals.closedSummary.mock
        .calls[0] as unknown as [unknown, unknown, Record<string, unknown>];
      expect(closed).not.toHaveProperty('sourceIds');
    });

    it('carries the reach and links of each part', async () => {
      const { service } = build();
      const report = await service.sales(
        userWith({ ...ALL, REPORTS: 'TEAM' }),
        PERIOD,
      );
      expect(report.leads?.reach).toBe('TEAM');
      expect(report.leads?.links).toEqual({
        ownerIds: [ME, 'u2'],
        exact: true,
      });
      expect(report.companyCurrency).toBe('AED');
    });

    it('checks the period before anything is read', async () => {
      const { service, mocks } = build();
      await expect(
        service.sales(userWith(ALL), { from: '2026-12-10', to: '2026-12-01' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mocks.settings.currencies).not.toHaveBeenCalled();
    });
  });

  describe('money', () => {
    it('is 403 without Billing or Deals View', async () => {
      const { service } = build();
      await expect(
        service.money(
          userWith({ REPORTS: 'COMPANY', BILLING: 'COMPANY' }),
          PERIOD,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.money(
          userWith({ REPORTS: 'COMPANY', DEALS: 'COMPANY' }),
          PERIOD,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('passes the Reports scope and staff ids to every money read', async () => {
      const { service, mocks } = build();
      const ids = ['3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b'];
      const report = await service.money(userWith(ALL), {
        ...PERIOD,
        ownerIds: ids,
      });
      const narrowing = { alsoScope: 'REPORTS', ownerIds: ids };
      expect(mocks.payments.receivedByDay).toHaveBeenCalledWith(
        expect.anything(),
        PERIOD,
        narrowing,
      );
      expect(mocks.taxInvoices.invoicedByDay).toHaveBeenCalledWith(
        expect.anything(),
        PERIOD,
        narrowing,
      );
      expect(mocks.payments.testCount).toHaveBeenCalledWith(
        expect.anything(),
        PERIOD,
        narrowing,
      );
      expect(mocks.payments.receivedByDeal).toHaveBeenCalledWith(
        expect.anything(),
        [PERIOD, { from: '2026-11-07', to: '2026-11-30' }],
        narrowing,
      );
      expect(mocks.cycles.ageing).toHaveBeenCalledWith(
        expect.anything(),
        narrowing,
        'AED',
      );
      expect(report.links).toEqual({ ownerIds: ids, exact: true });
      expect(report.topStaff.previousFrom).toBe('2026-11-07');
      expect(report.testPaymentsLeftOut).toBe(2);
      expect(report.months).toHaveLength(1);
    });
  });

  describe('service work', () => {
    it('is 403 without Client services View', async () => {
      const { service } = build();
      await expect(
        service.serviceWork(userWith({ REPORTS: 'COMPANY' }), PERIOD),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('passes the Reports scope and the filters, and fills empty months', async () => {
      const { service, mocks } = build();
      const report = await service.serviceWork(userWith(ALL), {
        from: '2026-10-15',
        to: '2026-12-24',
        assigneeIds: ['3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b'],
      });
      expect(mocks.work.outcomes).toHaveBeenCalledWith(
        expect.anything(),
        { from: '2026-10-15', to: '2026-12-24' },
        {
          alsoScope: 'REPORTS',
          assigneeIds: ['3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b'],
          serviceIds: undefined,
        },
      );
      expect(report.months.map((month) => [month.month, month.due])).toEqual([
        ['2026-10', 0],
        ['2026-11', 0],
        ['2026-12', 4],
      ]);
      expect(report.links.ownerIds).toEqual([
        '3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b',
      ]);
    });

    it('lets the 422 for too much work through unchanged', async () => {
      const { service, mocks } = build();
      mocks.work.outcomes.mockRejectedValueOnce(
        new UnprocessableEntityException('There is too much to show.'),
      );
      await expect(
        service.serviceWork(userWith(ALL), PERIOD),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });
  });

  describe('failures', () => {
    it('turns an unexpected error into this report s own 500, never its text', async () => {
      const { service, mocks } = build();
      mocks.leads.report.mockRejectedValueOnce(
        new Error('relation "Lead" does not exist'),
      );
      const error = await service
        .sales(userWith(ALL), PERIOD)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(InternalServerErrorException);
      expect((error as Error).message).toBe('The report could not be loaded');
    });

    it('maps a 5xx from an owning module to the same 500', async () => {
      const { service, mocks } = build();
      mocks.payments.receivedByDay.mockRejectedValueOnce(
        new ServiceUnavailableException('billing down'),
      );
      const error = await service
        .money(userWith(ALL), PERIOD)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(InternalServerErrorException);
      expect((error as Error).message).toBe('The report could not be loaded');
    });

    it('passes a 4xx from an owning module through', async () => {
      const { service, mocks } = build();
      mocks.cycles.ageing.mockRejectedValueOnce(new ForbiddenException('no'));
      await expect(service.money(userWith(ALL), PERIOD)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });
});
