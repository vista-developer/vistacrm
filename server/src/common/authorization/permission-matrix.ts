import {
  PermissionModule,
  PermissionScope,
  SystemRole,
} from '../../generated/prisma/client';
import type {
  PermissionEntry,
  PermissionFlags,
  PermissionMatrix,
} from '../types/auth-user';

export type RolePermissionRow = {
  module: PermissionModule;
  scope: PermissionScope;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canImport: boolean;
  canExport: boolean;
  canAssign: boolean;
  canSend: boolean;
  canConfigure: boolean;
};

function flags(value: boolean): PermissionFlags {
  return {
    view: value,
    create: value,
    edit: value,
    delete: value,
    import: value,
    export: value,
    assign: value,
    send: value,
    configure: value,
  };
}

function fromRow(row: RolePermissionRow): PermissionEntry {
  return {
    view: row.canView,
    create: row.canCreate,
    edit: row.canEdit,
    delete: row.canDelete,
    import: row.canImport,
    export: row.canExport,
    assign: row.canAssign,
    send: row.canSend,
    configure: row.canConfigure,
    scope: row.scope,
  };
}

/**
 * Builds the full permission matrix for a role. Super Admin gets everything at
 * COMPANY scope (rows ignored); a module with no row is denied at OWN scope.
 * ROLES is always denied for everyone else, whatever the rows say.
 */
export function buildPermissionMatrix(
  role: { systemRole: SystemRole | null },
  rows: RolePermissionRow[],
): PermissionMatrix {
  const isSuper = role.systemRole === SystemRole.SUPER_ADMIN;
  const byModule = new Map<PermissionModule, RolePermissionRow>();
  for (const row of rows) byModule.set(row.module, row);

  const matrix = {} as PermissionMatrix;
  for (const module of Object.values(PermissionModule)) {
    if (isSuper) {
      matrix[module] = { ...flags(true), scope: PermissionScope.COMPANY };
      continue;
    }
    // Roles & Permissions are Super Admin only; never configurable for others.
    const row =
      module === PermissionModule.ROLES ? undefined : byModule.get(module);
    if (module === PermissionModule.AUDIT_LOG) {
      // View only, whole company (DB CHECK); enforced here too.
      matrix[module] = {
        ...flags(false),
        view: row?.canView === true,
        scope: PermissionScope.COMPANY,
      };
      continue;
    }
    if (module === PermissionModule.INTEGRATIONS) {
      // View and Configure only, whole company (DB CHECK); enforced here too.
      matrix[module] = {
        ...flags(false),
        view: row?.canView === true,
        configure: row?.canConfigure === true,
        scope: PermissionScope.COMPANY,
      };
      continue;
    }
    matrix[module] = row
      ? fromRow(row)
      : { ...flags(false), scope: PermissionScope.OWN };
  }
  return matrix;
}
