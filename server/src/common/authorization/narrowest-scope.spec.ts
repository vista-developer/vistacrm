import {
  PermissionModule,
  type PermissionScope,
} from '../../generated/prisma/client';
import type { AuthUser } from '../types/auth-user';
import { narrowestScope, reachOf } from './narrowest-scope';

function userWith(
  scopes: Partial<Record<PermissionModule, PermissionScope>>,
  systemRole: 'SUPER_ADMIN' | null = null,
): Pick<AuthUser, 'companyRole' | 'permissions'> {
  const permissions = Object.fromEntries(
    Object.values(PermissionModule).map((module) => [
      module,
      { view: true, scope: scopes[module] ?? 'OWN' },
    ]),
  ) as unknown as AuthUser['permissions'];
  return {
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole },
    permissions,
  };
}

describe('narrowestScope', () => {
  it('orders OWN below TEAM below COMPANY', () => {
    const user = userWith({
      BILLING: 'COMPANY',
      DEALS: 'TEAM',
      LEADS: 'OWN',
    });
    expect(narrowestScope(user, ['BILLING'])).toBe('COMPANY');
    expect(narrowestScope(user, ['BILLING', 'DEALS'])).toBe('TEAM');
    expect(narrowestScope(user, ['BILLING', 'DEALS', 'LEADS'])).toBe('OWN');
    expect(narrowestScope(user, ['DEALS', 'BILLING'])).toBe('TEAM');
  });

  it('treats the whole company as the neutral element', () => {
    expect(narrowestScope(userWith({}), [])).toBe('COMPANY');
  });

  it('gives a Super Admin the whole company whatever the matrix says', () => {
    const admin = userWith({ BILLING: 'OWN', DEALS: 'OWN' }, 'SUPER_ADMIN');
    expect(reachOf(admin, 'BILLING')).toBe('COMPANY');
    expect(narrowestScope(admin, ['BILLING', 'DEALS'])).toBe('COMPANY');
  });

  it('reads the stored scope of a module without checking View', () => {
    const user = userWith({ TASKS: 'TEAM' });
    (user.permissions.TASKS as { view: boolean }).view = false;
    expect(reachOf(user, 'TASKS')).toBe('TEAM');
  });
});
