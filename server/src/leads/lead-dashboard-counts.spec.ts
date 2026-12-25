import type { AuthUser } from '../common/types/auth-user';
import { LeadsService } from './leads.service';

describe('LeadsService.dashboardCounts scope', () => {
  const team = {
    id: 'me',
    companyId: 'c1',
    company: { id: 'c1', name: 'Firm', timezone: 'Asia/Dubai' },
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
    permissions: { LEADS: { view: true, scope: 'TEAM' } },
    teamScopeUserIds: ['me', 'mate'],
  } as unknown as AuthUser;

  it('ANDs an owner with the scope, so an owner outside the team matches nothing', async () => {
    const wheres: { AND: Record<string, unknown>[] }[] = [];
    const count = jest.fn(
      (args: { where: { AND: Record<string, unknown>[] } }) => {
        wheres.push(args.where);
        return Promise.resolve(0);
      },
    );
    const service = new LeadsService(
      { lead: { count } } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await service.dashboardCounts(team, {
      ownerId: 'stranger',
      followUps: false,
      added: null,
    });
    const base = wheres[0]?.AND[0];
    expect(base.ownerId).toEqual({ in: ['me', 'mate'] });
    expect(base.companyId).toBe('c1');
    expect(base.archivedAt).toBeNull();
    expect(base.AND).toEqual([{ ownerId: 'stranger' }]);
  });
});
