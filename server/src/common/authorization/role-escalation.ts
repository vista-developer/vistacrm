import {
  PermissionScope,
  type PermissionModule,
} from '../../generated/prisma/client';
import type { AuthUser, PermissionFlags } from '../types/auth-user';
import { PERMISSION_ACTIONS } from './permission-action';

export const SCOPE_RANK: Record<PermissionScope, number> = {
  [PermissionScope.OWN]: 0,
  [PermissionScope.TEAM]: 1,
  [PermissionScope.COMPANY]: 2,
};

export type EscalationEntry = PermissionFlags & {
  module: PermissionModule;
  scope: PermissionScope;
};

/**
 * True when the role grants a capability the user lacks, or a viewable module
 * at a wider scope than the user's. A Super Admin never escalates.
 */
export function roleExceedsUser(
  user: Pick<AuthUser, 'isSuperAdmin' | 'permissions'>,
  entries: readonly EscalationEntry[],
): boolean {
  if (user.isSuperAdmin) return false;
  for (const entry of entries) {
    const own = user.permissions[entry.module];
    for (const action of PERMISSION_ACTIONS) {
      if (entry[action] && !own[action]) return true;
    }
    if (entry.view && SCOPE_RANK[entry.scope] > SCOPE_RANK[own.scope]) {
      return true;
    }
  }
  return false;
}
