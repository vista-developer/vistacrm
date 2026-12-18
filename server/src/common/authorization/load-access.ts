import type { Prisma } from '../../generated/prisma/client';
import type { AuthUser } from '../types/auth-user';
import { isSuperAdmin } from './is-super-admin';
import { buildPermissionMatrix } from './permission-matrix';

/**
 * What is read about a user to build an `AuthUser`, and what a reminder
 * recipient is checked with. One select and one builder, so a recipient is
 * checked exactly like a signed-in person (plan 17, 5.1).
 */
export const AUTH_USER_SELECT = {
  id: true,
  companyId: true,
  email: true,
  name: true,
  teamId: true,
  reportingManagerId: true,
  isActive: true,
  company: { select: { id: true, name: true, timezone: true } },
  companyRole: {
    select: {
      id: true,
      companyId: true,
      code: true,
      name: true,
      systemRole: true,
      permissions: {
        select: {
          module: true,
          scope: true,
          canView: true,
          canCreate: true,
          canEdit: true,
          canDelete: true,
          canImport: true,
          canExport: true,
          canAssign: true,
          canSend: true,
          canConfigure: true,
        },
      },
    },
  },
  managedTeams: {
    select: {
      id: true,
      members: { select: { id: true, companyId: true } },
    },
  },
  directReports: { select: { id: true, companyId: true } },
} satisfies Prisma.UserSelect;

export type AuthUserRow = Prisma.UserGetPayload<{
  select: typeof AUTH_USER_SELECT;
}>;

/** The access part of an `AuthUser`: role, matrix and team scope. */
export type LoadedAccess = Pick<
  AuthUser,
  | 'companyRole'
  | 'isSuperAdmin'
  | 'permissions'
  | 'managedTeamIds'
  | 'teamScopeUserIds'
>;

export function buildAccess(user: AuthUserRow): LoadedAccess {
  return {
    companyRole: {
      id: user.companyRole.id,
      code: user.companyRole.code,
      name: user.companyRole.name,
      systemRole: user.companyRole.systemRole,
    },
    isSuperAdmin: isSuperAdmin({ companyRole: user.companyRole }),
    permissions: buildPermissionMatrix(
      user.companyRole,
      user.companyRole.permissions,
    ),
    managedTeamIds: user.managedTeams.map((team) => team.id),
    teamScopeUserIds: [
      ...new Set([
        user.id,
        ...[
          ...user.managedTeams.flatMap((team) => team.members),
          ...user.directReports,
        ]
          .filter((member) => member.companyId === user.companyId)
          .map((member) => member.id),
      ]),
    ],
  };
}
