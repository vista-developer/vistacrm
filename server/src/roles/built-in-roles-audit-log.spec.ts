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
