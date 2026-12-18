import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { catalogActions } from './catalog-actions';

function userWith(catalog: Partial<PermissionEntry>): AuthUser {
  const base: PermissionEntry = {
    view: false,
    create: false,
    edit: false,
    delete: false,
    import: false,
    export: false,
    assign: false,
    send: false,
    configure: false,
    scope: 'COMPANY',
  };
  const permissions = Object.fromEntries(
    Object.values(PermissionModule).map((module) => [
      module,
      module === PermissionModule.CATALOG ? { ...base, ...catalog } : base,
    ]),
  ) as AuthUser['permissions'];
  return {
    permissions,
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
  } as unknown as AuthUser;
}

describe('catalogActions', () => {
  const admin = userWith({
    view: true,
    create: true,
    edit: true,
    delete: true,
  });
  const manager = userWith({ view: true });
  const editOnly = userWith({ view: true, edit: true });

  it('lets an admin edit, archive and delete an unused item', () => {
    expect(catalogActions(admin, 0)).toEqual({
      edit: true,
      archive: true,
      delete: true,
    });
  });

  it('gives Manager and Sales (view only) nothing', () => {
    expect(catalogActions(manager, 0)).toEqual({
      edit: false,
      archive: false,
      delete: false,
    });
  });

  it('lets a custom role with edit but not delete change but not delete', () => {
    expect(catalogActions(editOnly, 0)).toEqual({
      edit: true,
      archive: true,
      delete: false,
    });
  });

  it('refuses delete while anything uses the item', () => {
    // Service on a package line, service or package on a deal.
    expect(catalogActions(admin, 1).delete).toBe(false);
    expect(catalogActions(admin, 1).edit).toBe(true);
  });
});
