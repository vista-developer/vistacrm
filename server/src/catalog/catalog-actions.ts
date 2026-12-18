import { hasPermission } from '../common/authorization/has-permission';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';

export type CatalogActions = {
  edit: boolean;
  archive: boolean;
  delete: boolean;
};

/**
 * What the reader may do with one item (plan 18, 4.3). `usage` is the number
 * of things that use it; delete needs the permission and no use at all.
 * Repeats the route checks for the UI only.
 */
export function catalogActions(
  user: Pick<AuthUser, 'companyRole' | 'permissions'>,
  inUse: number,
): CatalogActions {
  const edit = hasPermission(user, PermissionModule.CATALOG, 'edit');
  return {
    edit,
    archive: edit,
    delete:
      hasPermission(user, PermissionModule.CATALOG, 'delete') && inUse === 0,
  };
}
