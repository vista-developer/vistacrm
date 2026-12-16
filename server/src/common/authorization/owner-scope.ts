import {
  PermissionScope,
  type PermissionModule,
} from '../../generated/prisma/client';
import type { AuthUser } from '../types/auth-user';
import { isSuperAdmin } from './is-super-admin';

export type ScopeFilter<F extends string> = {
  [K in F]?: string | { in: string[] };
};

type ScopeUser = Pick<
  AuthUser,
  'id' | 'companyRole' | 'permissions' | 'teamScopeUserIds'
>;

/** Owner ids visible to the user for a module; null means the whole company. */
export function scopeUserIds(
  user: ScopeUser,
  module: PermissionModule,
): string[] | null {
  if (isSuperAdmin(user)) return null;
  const scope = user.permissions[module].scope;
  switch (scope) {
    case PermissionScope.COMPANY:
      return null;
    case PermissionScope.TEAM:
      return user.teamScopeUserIds;
    case PermissionScope.OWN:
      return [user.id];
    default: {
      const unreachable: never = scope;
      return unreachable;
    }
  }
}

/**
 * Prisma where-fragment for Own / Team / Company scope. Callers add
 * `companyId` and `archivedAt` themselves. Does not check capabilities.
 */
export function ownerScope<F extends string = 'ownerId'>(
  user: ScopeUser,
  module: PermissionModule,
  field?: F,
): ScopeFilter<F> {
  const key = (field ?? 'ownerId') as F;
  const ids = scopeUserIds(user, module);
  if (ids === null) return {};
  const [only, ...rest] = ids;
  if (only !== undefined && rest.length === 0) {
    return { [key]: only } as ScopeFilter<F>;
  }
  return { [key]: { in: ids } } as ScopeFilter<F>;
}

/** Single-record check for detail/update paths after a company-scoped load. */
export function isInScope(
  user: ScopeUser,
  module: PermissionModule,
  ownerValue: string | null,
): boolean {
  const ids = scopeUserIds(user, module);
  if (ids === null) return true;
  if (ownerValue === null) return false;
  return ids.includes(ownerValue);
}
