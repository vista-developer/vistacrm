import {
  PermissionModule,
  type PermissionScope,
} from '../generated/prisma/client';
import type { AuthUser } from '../common/types/auth-user';
import { canSeeMoneyReport, reportLinks, reportReach } from './report-scope';

const ME = 'me';

function userWith(
  scopes: Partial<Record<PermissionModule, PermissionScope>>,
  team: string[] = [ME],
  systemRole: 'SUPER_ADMIN' | null = null,
): Pick<AuthUser, 'id' | 'companyRole' | 'permissions' | 'teamScopeUserIds'> {
  const permissions = Object.fromEntries(
    Object.values(PermissionModule).map((module) => [
      module,
      { view: true, scope: scopes[module] ?? 'OWN' },
    ]),
  ) as unknown as AuthUser['permissions'];
  return {
    id: ME,
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole },
    permissions,
    teamScopeUserIds: team,
  };
}

const LEADS = PermissionModule.LEADS;
const DEALS = PermissionModule.DEALS;

describe('reportReach', () => {
  it('is the narrowest of Reports and the modules', () => {
    const user = userWith({ REPORTS: 'TEAM', LEADS: 'COMPANY' });
    expect(reportReach(user, [LEADS])).toBe('TEAM');
    expect(
      reportReach(userWith({ REPORTS: 'COMPANY', LEADS: 'OWN' }), [LEADS]),
    ).toBe('OWN');
  });

  it('is the whole company for a Super Admin', () => {
    expect(
      reportReach(userWith({ REPORTS: 'OWN' }, [ME], 'SUPER_ADMIN'), [LEADS]),
    ).toBe('COMPANY');
  });
});

describe('reportLinks', () => {
  it('has no owner ids when Reports reach is not narrower', () => {
    const user = userWith({ REPORTS: 'COMPANY', LEADS: 'COMPANY' });
    expect(reportLinks(user, [LEADS], undefined)).toEqual({
      ownerIds: null,
      exact: true,
    });
    const team = userWith({ REPORTS: 'TEAM', LEADS: 'TEAM' }, ['a', 'b']);
    expect(reportLinks(team, [LEADS], null)).toEqual({
      ownerIds: null,
      exact: true,
    });
  });

  it('has no owner ids for a Super Admin', () => {
    const admin = userWith({}, [ME], 'SUPER_ADMIN');
    expect(reportLinks(admin, [LEADS, DEALS], [])).toEqual({
      ownerIds: null,
      exact: true,
    });
  });

  it('carries the page ids when Reports reach is not narrower', () => {
    const user = userWith({ REPORTS: 'COMPANY', LEADS: 'COMPANY' });
    expect(reportLinks(user, [LEADS], ['x', 'y'])).toEqual({
      ownerIds: ['x', 'y'],
      exact: true,
    });
  });

  it('gives the team ids when Reports is narrower than the module', () => {
    const user = userWith({ REPORTS: 'TEAM', LEADS: 'COMPANY' }, ['a', 'b']);
    expect(reportLinks(user, [LEADS], undefined)).toEqual({
      ownerIds: ['a', 'b'],
      exact: true,
    });
  });

  it('intersects the page ids with the reachable ones', () => {
    const user = userWith({ REPORTS: 'TEAM', LEADS: 'COMPANY' }, ['a', 'b']);
    expect(reportLinks(user, [LEADS], ['b', 'zzz'])).toEqual({
      ownerIds: ['b'],
      exact: true,
    });
  });

  it('gives only the reader at Own reach on Reports', () => {
    const user = userWith({ REPORTS: 'OWN', DEALS: 'COMPANY' });
    expect(reportLinks(user, [DEALS], undefined)).toEqual({
      ownerIds: [ME],
      exact: true,
    });
  });

  it('is not exact when more than 50 ids would be needed', () => {
    const team = Array.from({ length: 51 }, (_, index) => `u${index}`);
    const user = userWith({ REPORTS: 'TEAM', LEADS: 'COMPANY' }, team);
    expect(reportLinks(user, [LEADS], undefined).exact).toBe(false);
    const fifty = userWith(
      { REPORTS: 'TEAM', LEADS: 'COMPANY' },
      team.slice(1),
    );
    expect(reportLinks(fifty, [LEADS], undefined).exact).toBe(true);
  });

  it('is not exact when the page ids leave nobody in reach', () => {
    const user = userWith({ REPORTS: 'TEAM', LEADS: 'COMPANY' }, ['a', 'b']);
    expect(reportLinks(user, [LEADS], ['zzz'])).toEqual({
      ownerIds: [],
      exact: false,
    });
  });

  it('reads REPORTS reach through the narrowest of all modules', () => {
    const user = userWith({ REPORTS: 'TEAM', LEADS: 'TEAM', DEALS: 'OWN' });
    // Reports (team) is not narrower than the narrowest module (own).
    expect(reportLinks(user, [LEADS, DEALS], undefined)).toEqual({
      ownerIds: null,
      exact: true,
    });
  });
});

describe('canSeeMoneyReport', () => {
  it('refuses a reader who sees only their own billing', () => {
    expect(canSeeMoneyReport(userWith({ BILLING: 'OWN' }))).toBe(false);
  });
  it('allows Team and Company billing reach', () => {
    expect(canSeeMoneyReport(userWith({ BILLING: 'TEAM' }))).toBe(true);
    expect(canSeeMoneyReport(userWith({ BILLING: 'COMPANY' }))).toBe(true);
  });
  it('always allows Super Admin', () => {
    expect(
      canSeeMoneyReport(userWith({ BILLING: 'OWN' }, [ME], 'SUPER_ADMIN')),
    ).toBe(true);
  });
});
