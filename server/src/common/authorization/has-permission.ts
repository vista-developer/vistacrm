import type { PermissionModule } from '../../generated/prisma/client';
import type { AuthUser } from '../types/auth-user';
import { isSuperAdmin } from './is-super-admin';
import type { PermissionAction } from './permission-action';

/** Super Admin bypass is checked first and never reads the matrix. */
export function hasPermission(
  user: Pick<AuthUser, 'companyRole' | 'permissions'>,
  module: PermissionModule,
  action: PermissionAction,
): boolean {
  if (isSuperAdmin(user)) return true;
  return user.permissions[module][action];
}
