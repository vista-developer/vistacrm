import { BUILT_IN_ROLES } from '../../prisma/seed/built-in-roles';

describe('built-in roles and the audit log right (plan 27, 7.1 D)', () => {
  const matrixOf = (code: string) =>
    BUILT_IN_ROLES.find((role) => role.code === code)?.matrix ?? null;

  it('gives Admin View and nobody else anything, all at COMPANY scope', () => {
    expect(matrixOf('ADMIN')?.AUDIT_LOG).toEqual({
      scope: 'COMPANY',
      flags: ['canView'],
    });
    for (const code of ['MANAGER', 'SALES', 'SERVICE_STAFF']) {
      expect(matrixOf(code)?.AUDIT_LOG).toEqual({
        scope: 'COMPANY',
        flags: [],
      });
    }
  });
});

describe('built-in roles and the admin password right (plan 28e, 7.1)', () => {
  const usersOf = (code: string) =>
    BUILT_IN_ROLES.find((role) => role.code === code)?.matrix?.USERS;

  it('gives built-in Admin USERS Configure', () => {
    expect(usersOf('ADMIN')?.flags).toContain('canConfigure');
  });

  it('does not give Manager, Sales or Service staff USERS Configure', () => {
    for (const code of ['MANAGER', 'SALES', 'SERVICE_STAFF']) {
      expect(usersOf(code)?.flags ?? []).not.toContain('canConfigure');
    }
  });
});
