import { Injectable } from '@nestjs/common';
import { scopeUserIds } from '../common/authorization/owner-scope';
import type { AuthUser } from '../common/types/auth-user';
import {
  PermissionModule,
  PermissionScope,
  SystemRole,
  type Prisma,
} from '../generated/prisma/client';
import { RolesService } from '../roles/roles.service';
import type { AssignableRole } from '../roles/roles.types';

export const MSG_NOT_MANAGEABLE = 'You cannot manage this user.';
export const MSG_ONLY_SUPER_ADMIN_MANAGES =
  'Only a Super Admin can manage this user.';
export const MSG_ROLE_WIDER = "This user's role has more access than yours.";

export type ManageAccess = {
  isSuperAdmin: boolean;
  roles: AssignableRole[];
  roleIds: Set<string>;
};

/** Shared by the users and teams services: manageability and team scope. */
@Injectable()
export class UsersAccessService {
  constructor(private readonly roles: RolesService) {}

  async getAccess(user: AuthUser): Promise<ManageAccess> {
    const roles = await this.roles.listAssignableRoles(user);
    return {
      isSuperAdmin: user.isSuperAdmin,
      roles,
      roleIds: new Set(roles.map((role) => role.id)),
    };
  }

  /** A non-Super-Admin manages only users whose current role they could assign. */
  canManage(access: ManageAccess, targetRoleId: string): boolean {
    return access.isSuperAdmin || access.roleIds.has(targetRoleId);
  }

  /** First reason a user is not manageable, or null when it is. */
  lockReason(
    access: ManageAccess,
    target: { roleId: string; systemRole: SystemRole | null },
  ): string | null {
    if (this.canManage(access, target.roleId)) return null;
    return target.systemRole === SystemRole.SUPER_ADMIN
      ? MSG_ONLY_SUPER_ADMIN_MANAGES
      : MSG_ROLE_WIDER;
  }

  /** Prisma filter for the teams the caller can see under the USERS scope. */
  teamScopeWhere(user: AuthUser): Prisma.TeamWhereInput {
    if (scopeUserIds(user, PermissionModule.USERS) === null) return {};
    const scope = user.permissions[PermissionModule.USERS].scope;
    const ids: string[] = [];
    switch (scope) {
      case PermissionScope.TEAM:
        ids.push(...user.managedTeamIds);
        break;
      case PermissionScope.OWN:
      case PermissionScope.COMPANY:
        break;
      default: {
        const unreachable: never = scope;
        return unreachable;
      }
    }
    if (user.teamId) ids.push(user.teamId);
    return { id: { in: ids } };
  }
}
