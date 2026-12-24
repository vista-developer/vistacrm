import { Prisma } from '../generated/prisma/client';
import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { PaymentsService } from './payments.service';

function grant(scope: PermissionEntry['scope'], view = true): PermissionEntry {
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

function reader(
  deals: PermissionEntry['scope'] | null,
  billing: PermissionEntry['scope'] | null,
): AuthUser {
  const none = grant('OWN', false);
  return {
    id: 'me',
    companyId: 'c1',
    company: { id: 'c1', name: 'Firm', timezone: 'Asia/Dubai' },
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
    isSuperAdmin: false,
    permissions: {
      DEALS: deals === null ? none : grant(deals),
      BILLING: billing === null ? none : grant(billing),
      PROFORMAS: none,
    },
    teamScopeUserIds: ['me', 'mate'],
  } as unknown as AuthUser;
}

type Call = { where: { AND: Record<string, unknown>[] } };

function build(rows: unknown[] = []): {
  service: PaymentsService;
  groupBy: jest.Mock;
  count: jest.Mock;
} {
  const groupBy = jest.fn().mockResolvedValue(rows);
  const count = jest.fn().mockResolvedValue(0);
  const service = new PaymentsService(
    { payment: { groupBy, count, findMany: jest.fn() } } as never,
    ...(Array(11).fill({}) as [
      never,
      never,
      never,
      never,
      never,
      never,
      never,
      never,
      never,
      never,
      never,
    ]),
  );
  return { service, groupBy, count };
}

describe('PaymentsService money received', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-23T10:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('leaves out voided and test payments, within the deal-owner scope', async () => {
    const { service, groupBy } = build();
    await service.receivedSummary(reader('TEAM', 'COMPANY'), {});
    const where = (groupBy.mock.calls[0] as [Call])[0].where.AND;
    expect(where[0]).toEqual({
      companyId: 'c1',
      deal: {
        is: {
          AND: [{ ownerId: { in: ['me', 'mate'] } }, {}],
        },
      },
    });
    expect(where[1]).toEqual({ voidedAt: null, testMode: false });
  });

  it('counts only payments dated up to company today', async () => {
    const { service, groupBy } = build();
    await service.receivedSummary(reader('COMPANY', 'COMPANY'), {
      paidTo: '2027-01-31',
    });
    const range = (groupBy.mock.calls[0] as [Call])[0].where.AND[2] as {
      paidOn: { lte: Date };
    };
    expect(range.paidOn.lte.toISOString().slice(0, 10)).toBe('2026-12-23');
    const earlier = build();
    await earlier.service.receivedSummary(reader('COMPANY', 'COMPANY'), {
      paidFrom: '2026-12-01',
      paidTo: '2026-12-10',
    });
    const bounded = (earlier.groupBy.mock.calls[0] as [Call])[0].where
      .AND[2] as { paidOn: { gte: Date; lte: Date } };
    expect(bounded.paidOn.gte.toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(bounded.paidOn.lte.toISOString().slice(0, 10)).toBe('2026-12-10');
  });

  it('ANDs owners and currencies beside the scope, so they can only narrow', async () => {
    const { service, groupBy } = build();
    await service.receivedSummary(reader('OWN', 'OWN'), {
      ownerIds: ['stranger'],
      currencies: ['USD'],
    });
    const and = (groupBy.mock.calls[0] as [Call])[0].where.AND;
    expect(and).toContainEqual({ currency: { in: ['USD'] } });
    expect(and).toContainEqual({
      deal: { is: { ownerId: { in: ['stranger'] } } },
    });
    // The scope still holds the reader's own id, untouched by the owner filter.
    expect(JSON.stringify(and[0])).toContain('"ownerId":"me"');
  });

  it('ANDs a company filter beside the scope too', async () => {
    const { service, groupBy } = build();
    await service.receivedSummary(reader('COMPANY', 'COMPANY'), {
      accountIds: ['acc-1'],
    });
    expect((groupBy.mock.calls[0] as [Call])[0].where.AND).toContainEqual({
      deal: { is: { accountId: { in: ['acc-1'] } } },
    });
  });

  it('is empty and reads nothing without both Billing and Deals View', async () => {
    const onlyBilling = build();
    expect(
      await onlyBilling.service.receivedSummary(reader(null, 'COMPANY'), {}),
    ).toEqual([]);
    const onlyDeals = build();
    expect(
      await onlyDeals.service.receivedByDay(reader('COMPANY', null), {
        from: '2026-12-01',
        to: '2026-12-23',
      }),
    ).toEqual([]);
    expect(await onlyDeals.service.waitingCount(reader('COMPANY', null))).toBe(
      0,
    );
    expect(onlyBilling.groupBy).not.toHaveBeenCalled();
    expect(onlyDeals.groupBy).not.toHaveBeenCalled();
    expect(onlyDeals.count).not.toHaveBeenCalled();
  });

  it('gives per-currency strings, sorted, never added across currencies', async () => {
    const { service } = build([
      {
        currency: 'USD',
        _sum: { amount: new Prisma.Decimal('10.5') },
        _count: { _all: 1 },
      },
      {
        currency: 'AED',
        _sum: { amount: new Prisma.Decimal('300') },
        _count: { _all: 2 },
      },
    ]);
    expect(
      await service.receivedSummary(reader('COMPANY', 'COMPANY'), {}),
    ).toEqual([
      { currency: 'AED', amount: '300.00', payments: 2 },
      { currency: 'USD', amount: '10.50', payments: 1 },
    ]);
  });

  it('turns stored dates into day strings without moving them', async () => {
    const { service } = build([
      {
        paidOn: new Date('2026-11-30T00:00:00.000Z'),
        currency: 'AED',
        _sum: { amount: new Prisma.Decimal('1') },
        _count: { _all: 1 },
      },
    ]);
    const rows = await service.receivedByDay(reader('COMPANY', 'COMPANY'), {
      from: '2026-01-01',
      to: '2026-12-23',
    });
    expect(rows[0]?.day).toBe('2026-11-30');
  });

  it('counts test payments with the same scope and window, as a count', async () => {
    const { service, count } = build();
    await service.testCount(reader('COMPANY', 'COMPANY'), {
      from: '2026-01-01',
      to: '2026-12-23',
    });
    const and = (count.mock.calls[0] as [Call])[0].where.AND;
    expect(and[1]).toEqual({ voidedAt: null, testMode: true });
  });

  it('counts waiting payments with the waiting list fragment', async () => {
    const { service, count } = build();
    await service.waitingCount(reader('COMPANY', 'COMPANY'));
    expect((count.mock.calls[0] as [{ where: object }])[0].where).toMatchObject(
      { companyId: 'c1', billingCycleId: null, voidedAt: null },
    );
  });
});
