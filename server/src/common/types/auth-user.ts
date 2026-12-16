import type {
  PermissionModule,
  PermissionScope,
  SystemRole,
} from '../../generated/prisma/client';

export type PermissionFlags = {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  import: boolean;
  export: boolean;
  assign: boolean;
  send: boolean;
  configure: boolean;
};

export type PermissionEntry = PermissionFlags & { scope: PermissionScope };

export type PermissionMatrix = Record<PermissionModule, PermissionEntry>;

export type AuthUser = {
  id: string;
  companyId: string;
  email: string;
  name: string;
  teamId: string | null;
  reportingManagerId: string | null;
  sessionId: string;
  company: { id: string; name: string; timezone: string };
  companyRole: {
    id: string;
    code: string;
    name: string;
    systemRole: SystemRole | null;
  };
  isSuperAdmin: boolean;
  permissions: PermissionMatrix;
  managedTeamIds: string[];
  /** Own id + members of managed teams + direct reports (same company only). */
  teamScopeUserIds: string[];
};
