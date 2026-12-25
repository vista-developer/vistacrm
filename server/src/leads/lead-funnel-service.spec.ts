import type { AuthUser } from '../common/types/auth-user';
import { LeadsService } from './leads.service';

function reader(deals: boolean, scope: 'OWN' | 'TEAM' = 'TEAM'): AuthUser {
  return {
    id: 'me',
    companyId: 'c1',
    company: { id: 'c1', name: 'Firm', timezone: 'Asia/Dubai' },
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
    isSuperAdmin: false,
    permissions: {
      LEADS: { view: true, scope },
      DEALS: { view: deals, scope: 'OWN' },
    },
    teamScopeUserIds: ['me', 'mate'],
  } as unknown as AuthUser;
}

function build(): {
  service: LeadsService;
  groupBy: jest.Mock;
  count: jest.Mock;
  wonWhere: jest.Mock;
} {
  const groupBy = jest.fn().mockResolvedValue([
    { status: 'NEW', _count: { _all: 2 } },
    { status: 'CONVERTED', _count: { _all: 3 } },
    { status: 'JUNK', _count: { _all: 1 } },
  ]);
  const count = jest.fn().mockResolvedValue(2);
  const wonWhere = jest.fn(() => ({ marker: 'won' }));
  const service = new LeadsService(
    { lead: { groupBy, count } } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { wonWhere } as never,
    {} as never,
    {} as never,
  );
  return { service, groupBy, count, wonWhere };
}

describe('LeadsService.funnel', () => {
  it('reads the cohort in scope, not archived, in company time', async () => {
    const { service, groupBy } = build();
    await service.funnel(reader(true), {
      from: '2027-01-01',
      to: '2027-01-31',
    });
    const where = (groupBy.mock.calls[0] as [{ where: { AND: unknown[] } }])[0]
      .where.AND;
    expect(where[0]).toMatchObject({
      companyId: 'c1',
      ownerId: { in: ['me', 'mate'] },
    });
    expect(where[1]).toEqual({ archivedAt: null });
    const created = where[2] as { createdAt: { gte: Date; lt: Date } };
    // 1 January in Dubai starts at 20:00 UTC on 31 December.
    expect(created.createdAt.gte.toISOString()).toBe(
      '2026-12-31T20:00:00.000Z',
    );
    expect(created.createdAt.lt.toISOString()).toBe('2027-01-31T20:00:00.000Z');
  });

  it('counts won through the deals module fragment, only for converted leads', async () => {
    const { service, count, wonWhere } = build();
    const result = await service.funnel(reader(true), {
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(wonWhere).toHaveBeenCalledTimes(1);
    const and = (count.mock.calls[0] as [{ where: { AND: unknown[] } }])[0]
      .where.AND;
    expect(and).toContainEqual({ status: 'CONVERTED' });
    expect(and).toContainEqual({ convertedDeal: { is: { marker: 'won' } } });
    expect(result.funnel).toMatchObject({
      added: 6,
      converted: 3,
      won: 2,
    });
    expect(result.alsoCounted).toEqual({
      stillNew: 2,
      attempted: 0,
      unqualified: 0,
      junk: 1,
    });
  });

  it('gives won as null, and reads no deals, without Deals View', async () => {
    const { service, count, wonWhere } = build();
    const result = await service.funnel(reader(false), {
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(result.funnel.won).toBeNull();
    expect(count).not.toHaveBeenCalled();
    expect(wonWhere).not.toHaveBeenCalled();
  });
});
