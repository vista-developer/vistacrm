import {
  BadRequestException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import type { PermissionScope } from '../generated/prisma/client';
import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { DashboardService } from './dashboard.service';

const ME = 'user-me';

function entry(view: boolean, scope: PermissionScope = 'OWN'): PermissionEntry {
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
  systemRole: 'SUPER_ADMIN' | null = null,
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
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole },
    isSuperAdmin: systemRole === 'SUPER_ADMIN',
    permissions,
    managedTeamIds: [],
    teamScopeUserIds: [ME],
  };
}

const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

const pipeline = {
  openDeals: 7,
  awaitingPayment: 2,
  withoutAmount: 1,
  byCurrency: [],
  openStageIds: ['s1', 's2'],
  awaitingPaymentStageId: 's2',
  byStage: [],
  wonStageId: 's3',
};

function build(overrides: { billing?: jest.Mock } = {}) {
  const mocks = {
    leads: {
      dashboardCounts: jest.fn(() =>
        Promise.resolve({
          notContacted: 4,
          followUpLate: 2,
          followUpToday: 1,
          addedThisMonth: 9,
          addedLastMonth: 5,
          addedLastMonthToDate: 3,
        }),
      ),
      funnel: jest.fn(() =>
        Promise.resolve({
          funnel: {
            added: 10,
            contacted: 6,
            qualified: 4,
            converted: 2,
            won: 1,
          },
          alsoCounted: { stillNew: 1, attempted: 1, unqualified: 1, junk: 1 },
        }),
      ),
      list: jest.fn(() =>
        Promise.resolve({
          items: [
            {
              id: 'l1',
              name: 'Ann',
              createdAt: '2026-12-22T08:00:00.000Z',
              source: { id: 'src', name: 'Web', isActive: true },
              email: 'ann@example.test',
              phone: '+971500000000',
              actions: { edit: true },
            },
            {
              id: 'l2',
              name: 'Bob',
              createdAt: '2026-12-21T08:00:00.000Z',
              source: null,
              email: null,
            },
          ],
          total: 7,
          page: 1,
          limit: 5,
        }),
      ),
    },
    deals: {
      defaultStages: jest.fn(() =>
        Promise.resolve([
          { id: 's1', type: 'OPEN' },
          { id: 's3', type: 'WON' },
        ]),
      ),
      pipelineSummary: jest.fn(() => Promise.resolve(pipeline)),
      createdCounts: jest.fn(() =>
        Promise.resolve({ createdThisMonth: 6, createdLastMonthToDate: 4 }),
      ),
    },
    quotations: {
      dashboardCounts: jest.fn(() =>
        Promise.resolve({ awaitingAnswer: 3, expiringNext7Days: 1 }),
      ),
    },
    followUps: {
      dueCounts: jest.fn(() => Promise.resolve({ late: 2, dueToday: 6 })),
      list: jest.fn(() =>
        Promise.resolve({
          items: [
            {
              id: 'f1',
              type: 'CALL',
              title: null,
              dueAt: '2026-12-23T05:00:00.000Z',
              allDay: false,
              status: 'OPEN',
              record: { entity: 'LEAD', id: 'l1', name: 'Ann' },
              recordHidden: false,
              assignee: { id: ME, name: 'Me' },
              actions: { edit: true },
            },
            {
              id: 'f2',
              type: 'EMAIL',
              title: 'Send terms',
              dueAt: '2026-12-23T20:00:00.000Z',
              allDay: false,
              status: 'OPEN',
              record: null,
              recordHidden: true,
              assignee: { id: ME, name: 'Me' },
              actions: { edit: true },
            },
          ],
          total: 9,
          page: 1,
          limit: 5,
        }),
      ),
    },
    billing: {
      summary:
        overrides.billing ??
        jest.fn(() =>
          Promise.resolve({
            byCurrency: [
              {
                currency: 'AED',
                outstanding: '100.00',
                overdue: '40.00',
                dueNext30Days: '60.00',
                periods: 2,
                latePeriods: 1,
              },
            ],
          }),
        ),
      list: jest.fn(() =>
        Promise.resolve({
          items: [
            {
              id: 'b1',
              dueDate: '2026-12-30',
              status: 'PARTIAL',
              currency: 'AED',
              outstanding: '60.00',
              amount: '100.00',
              client: { id: 'a1', name: 'Acme' },
              deal: { id: 'd', title: 'Deal', owner: { id: 'u', name: 'U' } },
              actions: { x: 1 },
            },
          ],
          total: 4,
          page: 1,
          limit: 5,
        }),
      ),
    },
    work: {
      summary: jest.fn(() =>
        Promise.resolve({
          overdue: 3,
          dueNext7Days: 5,
          open: 20,
          servicesWithoutAssignee: null,
        }),
      ),
      stateCounts: jest.fn(() =>
        Promise.resolve({
          states: {
            late: 3,
            waitingDocuments: 4,
            inProgress: 8,
            notStarted: 5,
          },
          waitingDocumentsAll: 6,
        }),
      ),
      list: jest.fn(() =>
        Promise.resolve({
          items: [
            {
              id: 'w1',
              status: 'IN_PROGRESS',
              dueDate: '2026-12-20',
              overdue: true,
              periodStart: '2026-12-01',
              periodEnd: '2026-12-31',
              frequency: 'MONTHLY',
              service: { id: 'sv', name: 'VAT return' },
              client: { id: 'a2', name: null },
              assignee: { id: ME, name: 'Me', isActive: true },
              referenceNumber: 'R-1',
              actions: { move: true },
            },
          ],
          total: 12,
          page: 1,
          limit: 5,
        }),
      ),
    },
    clients: {
      dashboardCounts: jest.fn(() =>
        Promise.resolve({ active: 12, settingUp: 2 }),
      ),
    },
    payments: {
      waitingCount: jest.fn(() => Promise.resolve(3)),
      receivedByDay: jest.fn(() =>
        Promise.resolve([
          {
            day: '2026-12-02',
            currency: 'AED',
            amount: D('150.00'),
            payments: 2,
          },
          {
            day: '2026-11-10',
            currency: 'AED',
            amount: D('100.00'),
            payments: 1,
          },
          {
            day: '2026-12-03',
            currency: 'USD',
            amount: D('20.00'),
            payments: 1,
          },
        ]),
      ),
      testCount: jest.fn(() => Promise.resolve(2)),
    },
    taxInvoices: {
      invoicedByDay: jest.fn(() =>
        Promise.resolve([
          {
            day: '2026-12-05',
            currency: 'AED',
            net: D('80.00'),
            vat: D('4.00'),
            invoices: 1,
          },
        ]),
      ),
    },
    proformas: {
      dashboardCounts: jest.fn(() => Promise.resolve({ drafts: 4 })),
    },
    settings: {
      currencies: jest.fn(() =>
        Promise.resolve({ default: 'AED', active: ['AED', 'USD'] }),
      ),
    },
  };
  const service = new DashboardService(
    mocks.leads as never,
    mocks.deals as never,
    mocks.quotations as never,
    mocks.followUps as never,
    mocks.billing as never,
    mocks.work as never,
    mocks.clients as never,
    mocks.payments as never,
    mocks.taxInvoices as never,
    mocks.proformas as never,
    mocks.settings as never,
  );
  return { service, mocks };
}

const callsOf = (fn: jest.Mock): unknown[][] => fn.mock.calls as unknown[][];

const EVERYTHING: Partial<Record<PermissionModule, PermissionScope>> = {
  LEADS: 'COMPANY',
  DEALS: 'COMPANY',
  QUOTATIONS: 'COMPANY',
  TASKS: 'COMPANY',
  CLIENT_SERVICES: 'COMPANY',
  BILLING: 'COMPANY',
  ACCOUNTS: 'COMPANY',
  PROFORMAS: 'COMPANY',
};

const BILLING_FAILS = { BILLING: 'COMPANY', DEALS: 'COMPANY' } as const;

describe('DashboardService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-23T10:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('is null in every section without any View, and reads no module', async () => {
    const { service, mocks } = build();
    const result = await service.get(userWith({}));
    expect(Object.values(result.myWork)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(Object.values(result.myRows)).toEqual([null, null, null]);
    expect(Object.values(result.overview)).toEqual(
      Array(10).fill(null) as null[],
    );
    expect(result.comingUp).toEqual({ bills: null });
    for (const [name, mock] of Object.entries(mocks)) {
      // Only the company currency is read for a reader with no module.
      if (name === 'settings') continue;
      for (const fn of Object.values(mock)) {
        expect(fn).not.toHaveBeenCalled();
      }
    }
  });

  it('gates each section on its own module', async () => {
    const { service } = build();
    const result = await service.get(userWith({ LEADS: 'OWN', TASKS: 'OWN' }));
    expect(result.myWork.leads).not.toBeNull();
    expect(result.myWork.followUps).not.toBeNull();
    expect(result.myWork.deals).toBeNull();
    expect(result.myWork.quotations).toBeNull();
    expect(result.myWork.serviceWork).toBeNull();
    expect(result.overview.leads).not.toBeNull();
    expect(result.overview.followUps).not.toBeNull();
    for (const key of [
      'pipeline',
      'receivables',
      'clients',
      'serviceWork',
      'quotations',
      'proformas',
      'waitingPayments',
      'moneyReceived',
    ] as const) {
      expect(result.overview[key]).toBeNull();
    }
    expect(result.myRows.followUps).not.toBeNull();
    expect(result.myRows.newLeads).not.toBeNull();
    expect(result.myRows.work).toBeNull();
    expect(result.comingUp.bills).toBeNull();
  });

  it('needs both BILLING and DEALS for receivables, money, waiting payments and bills', async () => {
    for (const grants of [
      { BILLING: 'COMPANY' },
      { DEALS: 'COMPANY' },
    ] as const) {
      const { service, mocks } = build();
      const result = await service.get(userWith({ ...grants }));
      expect(result.overview.receivables).toBeNull();
      expect(result.overview.moneyReceived).toBeNull();
      expect(result.overview.waitingPayments).toBeNull();
      expect(result.comingUp.bills).toBeNull();
      expect(mocks.billing.summary).not.toHaveBeenCalled();
      expect(mocks.billing.list).not.toHaveBeenCalled();
      expect(mocks.payments.receivedByDay).not.toHaveBeenCalled();
      expect(mocks.payments.waitingCount).not.toHaveBeenCalled();
    }
    const both = build();
    const result = await both.service.get(
      userWith({ BILLING: 'COMPANY', DEALS: 'TEAM' }),
    );
    expect(result.overview.receivables).toMatchObject({ reach: 'TEAM' });
    expect(result.overview.waitingPayments).toEqual({
      reach: 'TEAM',
      count: 3,
    });
    expect(result.overview.moneyReceived?.reach).toBe('TEAM');
  });

  it('gates quotations and proformas on their own View', async () => {
    const { service } = build();
    const onlyProformas = await service.get(userWith({ PROFORMAS: 'TEAM' }));
    expect(onlyProformas.overview.proformas).toEqual({
      reach: 'TEAM',
      drafts: 4,
    });
    expect(onlyProformas.overview.quotations).toBeNull();
    const onlyQuotations = await service.get(userWith({ QUOTATIONS: 'OWN' }));
    expect(onlyQuotations.overview.quotations).toEqual({
      reach: 'OWN',
      awaitingAnswer: 3,
      expiringNext7Days: 1,
    });
    expect(onlyQuotations.overview.proformas).toBeNull();
  });

  it('narrows My work to the reader and leaves Overview unnarrowed', async () => {
    const { service, mocks } = build();
    await service.get(userWith(EVERYTHING));
    expect(callsOf(mocks.followUps.dueCounts).map((c) => c[1])).toEqual(
      expect.arrayContaining([{ assigneeId: ME }, {}]),
    );
    expect(callsOf(mocks.work.summary).map((c) => c[1])).toEqual(
      expect.arrayContaining([{ assigneeIds: [ME] }, {}]),
    );
    expect(callsOf(mocks.work.summary).map((c) => c[2])).toContainEqual({
      withUnassigned: false,
    });
    expect(mocks.deals.defaultStages).toHaveBeenCalledTimes(1);
    const stages = [
      { id: 's1', type: 'OPEN' },
      { id: 's3', type: 'WON' },
    ];
    expect(callsOf(mocks.deals.pipelineSummary).map((c) => c[1])).toEqual(
      expect.arrayContaining([{ ownerId: ME, stages }, { stages }]),
    );
    expect(callsOf(mocks.quotations.dashboardCounts).map((c) => c[1])).toEqual(
      expect.arrayContaining([
        { dealOwnerId: ME, today: '2026-12-23' },
        { today: '2026-12-23' },
      ]),
    );
    const leadCalls = callsOf(mocks.leads.dashboardCounts).map((c) => c[1]);
    expect(leadCalls).toContainEqual({
      ownerId: ME,
      followUps: true,
      added: null,
    });
    expect(leadCalls).toContainEqual({
      followUps: false,
      added: {
        thisMonth: { from: '2026-12-01', to: '2026-12-23' },
        lastMonth: { from: '2026-11-01', to: '2026-11-30' },
        lastMonthToDate: { from: '2026-11-01', to: '2026-11-23' },
      },
    });
  });

  it('reads follow-ups and service work once at Own reach, for the card and My work alike', async () => {
    const { service, mocks } = build();
    const result = await service.get(
      userWith({ TASKS: 'OWN', CLIENT_SERVICES: 'OWN' }),
    );
    expect(mocks.followUps.dueCounts).toHaveBeenCalledTimes(1);
    expect(mocks.work.summary).toHaveBeenCalledTimes(1);
    expect(result.myWork.followUps).toEqual({ dueToday: 6, late: 2 });
    expect(result.overview.followUps).toEqual({
      reach: 'OWN',
      dueToday: 6,
      late: 2,
    });
    expect(result.myWork.serviceWork).toEqual({ late: 3, dueNext7Days: 5 });
  });

  it('reads them twice at Team reach, and a Super Admin counts as Company', async () => {
    const team = build();
    await team.service.get(
      userWith({ TASKS: 'TEAM', CLIENT_SERVICES: 'TEAM' }),
    );
    expect(team.mocks.followUps.dueCounts).toHaveBeenCalledTimes(2);
    expect(team.mocks.work.summary).toHaveBeenCalledTimes(2);
    const admin = build();
    await admin.service.get(
      userWith({ TASKS: 'OWN', CLIENT_SERVICES: 'OWN' }, 'SUPER_ADMIN'),
    );
    expect(admin.mocks.followUps.dueCounts).toHaveBeenCalledTimes(2);
    expect(admin.mocks.work.summary).toHaveBeenCalledTimes(2);
  });

  it("asks each owning list for the reader's first rows with fixed arguments", async () => {
    const { service, mocks } = build();
    await service.get(userWith(EVERYTHING));
    expect(callsOf(mocks.followUps.list)[0]?.[1]).toMatchObject({
      view: 'DUE',
      assigneeIds: [ME],
      sort: 'dueAt',
      page: 1,
      limit: 5,
    });
    expect(callsOf(mocks.work.list)[0]?.[1]).toMatchObject({
      statuses: [
        'NOT_STARTED',
        'WAITING_DOCUMENTS',
        'IN_PROGRESS',
        'IN_REVIEW',
      ],
      assigneeIds: [ME],
      sort: 'dueDate',
      order: 'asc',
      page: 1,
      limit: 5,
    });
    expect(callsOf(mocks.leads.list)[0]?.[1]).toMatchObject({
      statuses: ['NEW'],
      ownerIds: [ME],
      sort: '-createdAt',
      page: 1,
      limit: 5,
    });
    expect(callsOf(mocks.billing.list)[0]?.[1]).toMatchObject({
      due: ['NEXT_30_DAYS'],
      sort: 'dueDate',
      order: 'asc',
      page: 1,
      limit: 5,
    });
  });

  it('maps rows from the list results, without actions or extra personal fields', async () => {
    const { service } = build();
    const result = await service.get(userWith(EVERYTHING));
    expect(result.myRows.followUps).toEqual({
      total: 9,
      items: [
        {
          id: 'f1',
          type: 'CALL',
          title: null,
          dueAt: '2026-12-23T05:00:00.000Z',
          allDay: false,
          // 05:00Z is before the fixed "now" of 10:00Z.
          late: true,
          record: { entity: 'LEAD', id: 'l1', name: 'Ann' },
        },
        {
          id: 'f2',
          type: 'EMAIL',
          title: 'Send terms',
          dueAt: '2026-12-23T20:00:00.000Z',
          allDay: false,
          late: false,
          // The list hid this record, so the dashboard does too.
          record: null,
        },
      ],
    });
    expect(result.myRows.work).toEqual({
      total: 12,
      items: [
        {
          id: 'w1',
          status: 'IN_PROGRESS',
          dueDate: '2026-12-20',
          late: true,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          frequency: 'MONTHLY',
          service: { id: 'sv', name: 'VAT return' },
          client: { id: 'a2', name: null },
        },
      ],
    });
    expect(result.myRows.newLeads).toEqual({
      total: 7,
      items: [
        {
          id: 'l1',
          name: 'Ann',
          createdAt: '2026-12-22T08:00:00.000Z',
          source: { id: 'src', name: 'Web' },
        },
        {
          id: 'l2',
          name: 'Bob',
          createdAt: '2026-12-21T08:00:00.000Z',
          source: null,
        },
      ],
    });
    expect(result.comingUp.bills).toEqual({
      total: 4,
      items: [
        {
          id: 'b1',
          dueDate: '2026-12-30',
          status: 'PARTIAL',
          currency: 'AED',
          outstanding: '60.00',
          client: { id: 'a1', name: 'Acme' },
        },
      ],
    });
  });

  it('labels each section with the reader reach and the narrowest for two modules', async () => {
    const { service } = build();
    const result = await service.get(
      userWith({
        LEADS: 'OWN',
        DEALS: 'COMPANY',
        BILLING: 'TEAM',
        TASKS: 'TEAM',
        CLIENT_SERVICES: 'COMPANY',
        ACCOUNTS: 'COMPANY',
      }),
    );
    expect(result.overview.leads?.reach).toBe('OWN');
    expect(result.overview.pipeline?.reach).toBe('COMPANY');
    expect(result.overview.receivables?.reach).toBe('TEAM');
    expect(result.overview.moneyReceived?.reach).toBe('TEAM');
    expect(result.overview.waitingPayments?.reach).toBe('TEAM');
    expect(result.overview.followUps?.reach).toBe('TEAM');
    expect(result.overview.serviceWork?.reach).toBe('COMPANY');
    expect(result.overview.clients?.reach).toBe('COMPANY');
  });

  it('gives a Super Admin the whole company', async () => {
    const { service } = build();
    const result = await service.get(userWith({ LEADS: 'OWN' }, 'SUPER_ADMIN'));
    expect(result.overview.leads?.reach).toBe('COMPANY');
    expect(result.overview.receivables?.reach).toBe('COMPANY');
  });

  it('passes the figures through, with company days, the company currency and the new fields', async () => {
    const { service } = build();
    const result = await service.get(userWith(EVERYTHING));
    expect(result).toMatchObject({
      today: '2026-12-23',
      monthStart: '2026-12-01',
      lastMonthStart: '2026-11-01',
      lastMonthEnd: '2026-11-30',
      lastMonthSameDay: '2026-11-23',
      companyCurrency: 'AED',
      me: { id: ME },
    });
    expect(result.myWork.deals).toEqual({
      awaitingPayment: 2,
      open: 7,
      awaitingPaymentStageId: 's2',
      openStageIds: ['s1', 's2'],
    });
    expect(result.overview.pipeline).toMatchObject({
      byStage: [],
      wonStageId: 's3',
      createdThisMonth: 6,
      createdLastMonthToDate: 4,
    });
    expect(result.overview.serviceWork).toMatchObject({
      late: 3,
      dueNext7Days: 5,
      open: 20,
      states: { late: 3, waitingDocuments: 4, inProgress: 8, notStarted: 5 },
      waitingDocumentsAll: 6,
    });
    expect(result.overview.leads).toMatchObject({
      addedThisMonth: 9,
      addedLastMonth: 5,
      addedLastMonthToDate: 3,
      notContacted: 4,
    });
    expect(result.overview.receivables?.byCurrency[0]).toMatchObject({
      latePeriods: 1,
    });
    expect(result.overview.clients).toMatchObject({
      active: 12,
      settingUp: 2,
    });
  });

  it('works out the money card per currency from one by-day read', async () => {
    const { service, mocks } = build();
    const result = await service.get(userWith(EVERYTHING));
    expect(callsOf(mocks.payments.receivedByDay)).toHaveLength(1);
    expect(callsOf(mocks.payments.receivedByDay)[0]?.[1]).toEqual({
      from: '2026-11-01',
      to: '2026-12-23',
    });
    expect(result.overview.moneyReceived).toEqual({
      reach: 'COMPANY',
      byCurrency: [
        {
          currency: 'AED',
          thisMonth: '150.00',
          payments: 2,
          lastMonthToDate: '100.00',
          changePercent: 50,
        },
        {
          currency: 'USD',
          thisMonth: '20.00',
          payments: 1,
          lastMonthToDate: '0.00',
          changePercent: null,
        },
      ],
    });
  });

  describe('failures', () => {
    it('answers its own 500 without leaking the cause when a read fails', async () => {
      const { service } = build({
        billing: jest.fn(() =>
          Promise.reject(new Error('select * from secret')),
        ),
      });
      const failing = service.get(userWith(BILLING_FAILS));
      await expect(failing).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
      await expect(failing).rejects.toThrow(
        'The dashboard could not be loaded',
      );
    });

    it('replaces the 5xx text of an owning module with its own', async () => {
      const { service } = build({
        billing: jest.fn(() =>
          Promise.reject(
            new InternalServerErrorException('Failed to load billing periods'),
          ),
        ),
      });
      await expect(service.get(userWith(BILLING_FAILS))).rejects.toThrow(
        'The dashboard could not be loaded',
      );
      const unavailable = build({
        billing: jest.fn(() =>
          Promise.reject(new ServiceUnavailableException('db down')),
        ),
      });
      await expect(
        unavailable.service.get(userWith(BILLING_FAILS)),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    });

    it('lets a 4xx through unchanged', async () => {
      const { service } = build({
        billing: jest.fn(() => Promise.reject(new BadRequestException('Nope'))),
      });
      await expect(service.get(userWith(BILLING_FAILS))).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('maps the chart endpoints the same way', async () => {
      const { service, mocks } = build();
      mocks.payments.receivedByDay.mockRejectedValueOnce(new Error('boom'));
      await expect(service.money(userWith(BILLING_FAILS))).rejects.toThrow(
        'The dashboard could not be loaded',
      );
      mocks.leads.funnel.mockRejectedValueOnce(new Error('boom'));
      await expect(
        service.leadFunnel(userWith({ LEADS: 'COMPANY' }), 'THIS_MONTH'),
      ).rejects.toThrow('The dashboard could not be loaded');
    });
  });

  describe('money', () => {
    it('is null, and reads nothing, without both BILLING and DEALS', async () => {
      for (const grants of [
        {},
        { BILLING: 'COMPANY' },
        { DEALS: 'COMPANY' },
      ] as const) {
        const { service, mocks } = build();
        expect(await service.money(userWith({ ...grants }))).toBeNull();
        expect(mocks.payments.receivedByDay).not.toHaveBeenCalled();
        expect(mocks.taxInvoices.invoicedByDay).not.toHaveBeenCalled();
        expect(mocks.payments.testCount).not.toHaveBeenCalled();
      }
    });

    it('makes 12 months from the first of the month 11 back, in three reads', async () => {
      const { service, mocks } = build();
      const result = await service.money(
        userWith({ BILLING: 'TEAM', DEALS: 'COMPANY' }),
      );
      const window = { from: '2026-01-01', to: '2026-12-23' };
      expect(callsOf(mocks.payments.receivedByDay)[0]?.[1]).toEqual(window);
      expect(callsOf(mocks.taxInvoices.invoicedByDay)[0]?.[1]).toEqual(window);
      expect(callsOf(mocks.payments.testCount)[0]?.[1]).toEqual(window);
      expect(result?.reach).toBe('TEAM');
      expect(result?.from).toBe('2026-01-01');
      expect(result?.to).toBe('2026-12-23');
      expect(result?.months).toHaveLength(12);
      expect(result?.months[0]?.month).toBe('2026-01');
      expect(result?.months[11]?.month).toBe('2026-12');
      expect(result?.currencies).toEqual(['AED', 'USD']);
      expect(result?.testPaymentsLeftOut).toBe(2);
      const december = result?.months[11]?.byCurrency.find(
        (cell) => cell.currency === 'AED',
      );
      expect(december).toMatchObject({
        received: '150.00',
        invoicedNet: '80.00',
        invoicedVat: '4.00',
        invoicedTotal: '84.00',
      });
    });
  });

  describe('leadFunnel', () => {
    it('is null without Leads View', async () => {
      const { service, mocks } = build();
      expect(
        await service.leadFunnel(userWith({ DEALS: 'COMPANY' }), 'THIS_MONTH'),
      ).toBeNull();
      expect(mocks.leads.funnel).not.toHaveBeenCalled();
    });

    it('reads the period the server worked out from company today', async () => {
      const { service, mocks } = build();
      const result = await service.leadFunnel(
        userWith({ LEADS: 'TEAM', DEALS: 'COMPANY' }),
        'LAST_3_MONTHS',
      );
      expect(callsOf(mocks.leads.funnel)[0]?.[1]).toEqual({
        from: '2026-10-01',
        to: '2026-12-23',
      });
      expect(result).toMatchObject({
        reach: 'TEAM',
        period: 'LAST_3_MONTHS',
        from: '2026-10-01',
        to: '2026-12-23',
        wonStageId: 's3',
      });
      expect(result?.funnel.won).toBe(1);
    });

    it('finds no Won stage without Deals View, and reads no pipeline', async () => {
      const { service, mocks } = build();
      const result = await service.leadFunnel(
        userWith({ LEADS: 'OWN' }),
        'LAST_MONTH',
      );
      expect(result?.wonStageId).toBeNull();
      expect(mocks.deals.defaultStages).not.toHaveBeenCalled();
      expect(callsOf(mocks.leads.funnel)[0]?.[1]).toEqual({
        from: '2026-11-01',
        to: '2026-11-30',
      });
    });
  });

  it('has no database access of its own', () => {
    expect(DashboardService.length).toBe(11);
    const { service } = build();
    expect(Object.keys(service)).not.toContain('prisma');
  });
});

describe('DashboardService.leadsByOwner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-23T10:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  const totals = {
    received: 0,
    new: 0,
    atc: 0,
    contacted: 0,
    qualified: 0,
    converted: 0,
    closed: 0,
  };

  it('is null without Leads View and for an Own-scope reader', async () => {
    const none = build();
    expect(await none.service.leadsByOwner(userWith({}), {})).toBeNull();
    const own = build();
    expect(
      await own.service.leadsByOwner(userWith({ LEADS: 'OWN' }), {}),
    ).toBeNull();
  });

  it('reads the period in company time and labels the reach', async () => {
    const { service, mocks } = build();
    const countByOwner = jest.fn(() => Promise.resolve({ rows: [], totals }));
    (mocks.leads as unknown as Record<string, jest.Mock>).countByOwner =
      countByOwner;
    const team = await service.leadsByOwner(userWith({ LEADS: 'TEAM' }), {});
    expect(team).toEqual({
      from: '2026-12-23',
      to: '2026-12-23',
      reach: 'TEAM',
      rows: [],
      totals,
    });
    expect(callsOf(countByOwner)[0]?.[1]).toEqual({
      from: '2026-12-23',
      to: '2026-12-23',
    });
    const admin = await service.leadsByOwner(
      userWith({ LEADS: 'OWN' }, 'SUPER_ADMIN'),
      { from: '2026-11-01', to: '2026-11-30' },
    );
    expect(admin?.reach).toBe('COMPANY');
    expect(admin?.from).toBe('2026-11-01');
  });
});

describe('DashboardService rankings', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-23T10:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('lead sources are null without Leads View and read the funnel window for any reach', async () => {
    const none = build();
    expect(
      await none.service.leadSources(userWith({}), 'THIS_MONTH'),
    ).toBeNull();
    const { service, mocks } = build();
    const countBySource = jest.fn(() =>
      Promise.resolve({ rows: [], others: 0, total: 0 }),
    );
    (mocks.leads as unknown as Record<string, jest.Mock>).countBySource =
      countBySource;
    const own = await service.leadSources(
      userWith({ LEADS: 'OWN' }),
      'LAST_3_MONTHS',
    );
    expect(own).toMatchObject({
      reach: 'OWN',
      from: '2026-10-01',
      to: '2026-12-23',
    });
    expect(callsOf(countBySource)[0]?.[1]).toEqual({
      from: '2026-10-01',
      to: '2026-12-23',
    });
  });

  it('follow-ups by staff are null for Own reach and without Tasks View', async () => {
    const { service, mocks } = build();
    const countByAssignee = jest.fn(() =>
      Promise.resolve({
        rows: [],
        totals: { due: 0, done: 0, open: 0, late: 0 },
      }),
    );
    (mocks.followUps as unknown as Record<string, jest.Mock>).countByAssignee =
      countByAssignee;
    expect(await service.followUpsByOwner(userWith({}), {})).toBeNull();
    expect(
      await service.followUpsByOwner(userWith({ TASKS: 'OWN' }), {}),
    ).toBeNull();
    expect(countByAssignee).not.toHaveBeenCalled();
    expect(
      (await service.followUpsByOwner(userWith({ TASKS: 'TEAM' }), {}))?.reach,
    ).toBe('TEAM');
    const read = await service.followUpsByOwner(userWith({ TASKS: 'TEAM' }), {
      from: '2026-12-01',
      to: '2026-12-23',
    });
    expect(read?.from).toBe('2026-12-01');
    expect(callsOf(countByAssignee).at(-1)?.[1]).toEqual({
      from: '2026-12-01',
      to: '2026-12-23',
    });
    const today = await service.followUpsByOwner(
      userWith({ TASKS: 'COMPANY' }),
      {},
    );
    expect([today?.from, today?.to]).toEqual(['2026-12-23', '2026-12-23']);
  });

  it('top clients and staff are null without both Billing and Deals View', async () => {
    for (const grants of [
      {},
      { BILLING: 'COMPANY' },
      { DEALS: 'COMPANY' },
    ] as const) {
      const { service, mocks } = build();
      const receivedByDeal = jest.fn();
      (mocks.payments as unknown as Record<string, jest.Mock>).receivedByDeal =
        receivedByDeal;
      expect(
        await service.topClients(userWith({ ...grants }), 'THIS_QUARTER'),
      ).toBeNull();
      expect(
        await service.topStaff(userWith({ ...grants }), 'THIS_YEAR'),
      ).toBeNull();
      expect(receivedByDeal).not.toHaveBeenCalled();
    }
  });

  it('top staff reads the quarter and the same stretch of the one before in one call', async () => {
    const { service, mocks } = build();
    const receivedByDeal = jest.fn(() =>
      Promise.resolve({ windows: [[], []], deals: new Map() }),
    );
    (mocks.payments as unknown as Record<string, jest.Mock>).receivedByDeal =
      receivedByDeal;
    const result = await service.topStaff(
      userWith({ BILLING: 'COMPANY', DEALS: 'COMPANY' }),
      'THIS_QUARTER',
    );
    expect(callsOf(receivedByDeal)[0]?.[1]).toEqual([
      { from: '2026-10-01', to: '2026-12-23' },
      { from: '2026-07-01', to: '2026-09-23' },
    ]);
    expect(result).toMatchObject({
      previousFrom: '2026-07-01',
      previousTo: '2026-09-23',
      companyCurrency: 'AED',
      byCurrency: [],
    });
  });
});
