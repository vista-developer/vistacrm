import {
  PermissionScope,
  type PermissionModule,
} from '../../generated/prisma/client';
import type { AuthUser } from '../types/auth-user';
import { isSuperAdmin } from './is-super-admin';

/** How far a reader's view of a module reaches (UI: Yours, Your team, Whole company). */
export type Reach = PermissionScope;

type ScopeUser = Pick<AuthUser, 'companyRole' | 'permissions'>;

const WIDTH: Record<PermissionScope, number> = {
  OWN: 0,
  TEAM: 1,
  COMPANY: 2,
};

/** The reader's stored scope on one module; Super Admin is the whole company. Callers check View first. */
export function reachOf(user: ScopeUser, module: PermissionModule): Reach {
  if (isSuperAdmin(user)) return PermissionScope.COMPANY;
  return user.permissions[module].scope;
}

/**
 * The narrowest reach over several modules (OWN < TEAM < COMPANY), for a
 * figure that is limited by every one of them. An empty list is the whole
 * company, the neutral element.
 */
export function narrowestScope(
  user: ScopeUser,
  modules: readonly PermissionModule[],
): Reach {
  let narrowest: Reach = PermissionScope.COMPANY;
  for (const module of modules) {
    const reach = reachOf(user, module);
    if (WIDTH[reach] < WIDTH[narrowest]) narrowest = reach;
  }
  return narrowest;
}
