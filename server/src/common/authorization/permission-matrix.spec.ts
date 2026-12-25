import {
  PermissionModule,
  PermissionScope,
  SystemRole,
} from '../../generated/prisma/client';
import { buildPermissionMatrix, RolePermissionRow } from './permission-matrix';

const MODULES = Object.values(PermissionModule);

function flagValues(entry: object): unknown[] {
  return Object.entries(entry)
    .filter(([k]) => k !== 'scope')
    .map(([, v]): unknown => v);
}

function row(
  module: PermissionModule,
  scope: PermissionScope,
  value: boolean,
): RolePermissionRow {
  return {
    module,
    scope,
    canView: value,
    canCreate: value,
    canEdit: value,
    canDelete: value,
    canImport: value,
    canExport: value,
    canAssign: value,
    canSend: value,
    canConfigure: value,
  };
}

describe('buildPermissionMatrix', () => {
  it('gives Super Admin everything at COMPANY, ignoring stray rows', () => {
    const m = buildPermissionMatrix({ systemRole: SystemRole.SUPER_ADMIN }, [
      row('LEADS', 'OWN', false),
    ]);
    expect(Object.keys(m).sort()).toEqual([...MODULES].sort());
    for (const mod of MODULES) {
      expect(m[mod].scope).toBe('COMPANY');
      const flags = flagValues(m[mod]);
      expect(flags.every((v) => v === true)).toBe(true);
      expect(flags).toHaveLength(9);
    }
  });

  it('denies a module with no row at OWN scope', () => {
    const m = buildPermissionMatrix({ systemRole: SystemRole.SALES }, [
      row('LEADS', 'TEAM', true),
    ]);
    expect(Object.keys(m)).toHaveLength(MODULES.length);
    expect(m.LEADS.scope).toBe('TEAM');
    expect(m.LEADS.view).toBe(true);
    expect(m.DEALS.scope).toBe('OWN');
    const flags = flagValues(m.DEALS);
    expect(flags.every((v) => v === false)).toBe(true);
  });

  it('treats a custom role (null systemRole) like a normal role', () => {
    const m = buildPermissionMatrix({ systemRole: null }, []);
    expect(m.USERS.view).toBe(false);
    expect(m.USERS.scope).toBe('OWN');
  });
});

describe('AUDIT_LOG in the matrix', () => {
  it('is view only at COMPANY scope even if a row says more', () => {
    const m = buildPermissionMatrix({ systemRole: SystemRole.ADMIN }, [
      row('AUDIT_LOG', 'OWN', true),
    ]);
    expect(m.AUDIT_LOG).toMatchObject({
      scope: 'COMPANY',
      view: true,
      export: false,
      edit: false,
      configure: false,
    });
  });

  it('is denied without a row', () => {
    const m = buildPermissionMatrix({ systemRole: SystemRole.SALES }, []);
    expect(m.AUDIT_LOG.view).toBe(false);
  });
});

describe('INTEGRATIONS in the matrix', () => {
  it('is view and configure only at COMPANY scope', () => {
    const m = buildPermissionMatrix({ systemRole: SystemRole.ADMIN }, [
      { ...row('INTEGRATIONS', 'OWN', true), canEdit: true, canExport: true },
    ]);
    expect(m.INTEGRATIONS).toMatchObject({
      scope: 'COMPANY',
      view: true,
      edit: false,
      export: false,
    });
  });

  it('is denied without a row', () => {
    const m = buildPermissionMatrix({ systemRole: SystemRole.SALES }, []);
    expect(m.INTEGRATIONS.view).toBe(false);
    expect(m.INTEGRATIONS.configure).toBe(false);
  });
});
