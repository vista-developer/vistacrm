import type { INestApplication } from '@nestjs/common';
import { BUILT_IN_ROLES } from '../prisma/seed/built-in-roles';
import { AuthService } from '../src/auth/auth.service';
import {
  isInScope,
  ownerScope,
  scopeUserIds,
} from '../src/common/authorization/owner-scope';
import { buildPermissionMatrix } from '../src/common/authorization/permission-matrix';
import type { AuthUser } from '../src/common/types/auth-user';
import {
  PermissionModule,
  PermissionScope,
} from '../src/generated/prisma/client';
import type { AccessTokenPayload } from '../src/auth/token.service';
import {
  createTestApp,
  login,
  mkBuiltInRole,
  mkLoginUserIn,
} from './helpers/app';
import { disconnect, mkCompany, mkUser, Tx, withRollback } from './helpers/db';

function fakeUser(
  scope: PermissionScope | 'SUPER',
  team: string[] = ['me', 'a', 'b'],
): AuthUser {
  const rows = Object.values(PermissionModule).map((module) => ({
    module,
    scope: scope === 'SUPER' ? PermissionScope.OWN : scope,
    canView: true,
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canImport: false,
    canExport: false,
    canAssign: false,
    canSend: false,
    canConfigure: false,
  }));
  const code = scope === 'SUPER' ? 'SUPER_ADMIN' : 'SALES';
  const role = { id: 'r', code, name: code, systemRole: code } as never;
  return {
    id: 'me',
    isSuperAdmin: scope === 'SUPER',
    companyRole: role,
    permissions: buildPermissionMatrix(role, rows),
    teamScopeUserIds: team,
  } as unknown as AuthUser;
}

describe('owner-scope (unit)', () => {
  const m = PermissionModule.LEADS;
  it('OWN', () => {
    const u = fakeUser('OWN');
    expect(scopeUserIds(u, m)).toEqual(['me']);
    expect(ownerScope(u, m)).toEqual({ ownerId: 'me' });
    expect(ownerScope(u, m, 'assigneeId')).toEqual({ assigneeId: 'me' });
    expect(isInScope(u, m, 'me')).toBe(true);
    expect(isInScope(u, m, 'a')).toBe(false);
    expect(isInScope(u, m, null)).toBe(false);
  });
  it('TEAM', () => {
    const u = fakeUser('TEAM');
    expect(ownerScope(u, m)).toEqual({ ownerId: { in: ['me', 'a', 'b'] } });
    expect(isInScope(u, m, 'a')).toBe(true);
    expect(isInScope(u, m, 'z')).toBe(false);
  });
  it('COMPANY', () => {
    const u = fakeUser('COMPANY');
    expect(scopeUserIds(u, m)).toBeNull();
    expect(ownerScope(u, m)).toEqual({});
    expect(isInScope(u, m, 'z')).toBe(true);
    expect(isInScope(u, m, null)).toBe(true);
  });
  it('Super Admin ignores row scope', () => {
    const u = fakeUser('SUPER');
    expect(ownerScope(u, m)).toEqual({});
    expect(scopeUserIds(u, m)).toBeNull();
    expect(isInScope(u, m, null)).toBe(true);
  });
});

describe('owner-scope (db)', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });
  afterAll(disconnect);

  it('teamScopeUserIds = self + managed team members + direct reports, same company only', () =>
    withRollback(async (tx: Tx) => {
      const company = await mkCompany(tx);
      const other = await mkCompany(tx);
      const sales = BUILT_IN_ROLES.find((r) => r.code === 'SALES')!;
      const role = await mkBuiltInRole(tx, company.id, sales);
      const otherRole = await mkBuiltInRole(tx, other.id, sales);
      app = await createTestApp(tx);

      const M = await mkLoginUserIn(tx, company.id, role.id);
      const team = await tx.team.create({
        data: { companyId: company.id, name: 'T', managerId: M.id },
      });
      const A = await mkUser(tx, company.id, role.id, { teamId: team.id });
      const B = await mkUser(tx, company.id, role.id, { teamId: team.id });
      const E = await mkUser(tx, company.id, role.id, {
        teamId: team.id,
        isActive: false,
      });
      const C = await mkUser(tx, company.id, role.id, {
        reportingManagerId: M.id,
      });
      const D = await mkUser(tx, company.id, role.id);
      const D2 = await mkUser(tx, company.id, role.id, {
        reportingManagerId: A.id,
      });
      const X = await mkUser(tx, other.id, otherRole.id, {
        reportingManagerId: M.id,
      });

      const session = await login(app, M.email);
      const payload = JSON.parse(
        Buffer.from(session.accessToken.split('.')[1], 'base64url').toString(),
      ) as AccessTokenPayload;
      const user = await app.get(AuthService).loadAuthUser(payload);

      expect(new Set(user.teamScopeUserIds)).toEqual(
        new Set([M.id, A.id, B.id, E.id, C.id]),
      );
      expect(user.teamScopeUserIds).not.toContain(D.id);
      expect(user.teamScopeUserIds).not.toContain(D2.id);
      expect(user.teamScopeUserIds).not.toContain(X.id);
    }));
});
