import type {
  PermissionModule,
  PermissionScope,
  SystemRole,
} from '../generated/prisma/client';
import type { PermissionFlags } from '../common/types/auth-user';

export type RolePermissionEntry = PermissionFlags & {
  module: PermissionModule;
  scope: PermissionScope;
};

export type RoleSummary = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  systemRole: SystemRole | null;
  isSystem: boolean;
  isDefault: boolean;
  userCount: number;
  updatedAt: string;
  editable: boolean;
  deletable: boolean;
  lockReason: string | null;
};

export type RoleDetail = RoleSummary & {
  permissions: RolePermissionEntry[];
};

/** A role the caller may assign to a user. */
export type AssignableRole = {
  id: string;
  name: string;
  systemRole: SystemRole | null;
  isDefault: boolean;
};

export type { Paginated } from '../common/types/paginated';
