import { SystemRole } from '../../generated/prisma/client';
import type { AuthUser } from '../types/auth-user';

/** Only the SUPER_ADMIN system role is special-cased; titles carry no authority. */
export function isSuperAdmin(user: Pick<AuthUser, 'companyRole'>): boolean {
  return user.companyRole.systemRole === SystemRole.SUPER_ADMIN;
}
