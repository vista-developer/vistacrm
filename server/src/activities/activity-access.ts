/**
 * Who may see and change which activity (plan 14, 5.1 to 5.5). Pure. The
 * gathering rule (home, own, timeline, module) lives in
 * `common/authorization/record-links.ts`, shared with files; this file keeps
 * what is only about activities.
 */
import { hasPermission } from '../common/authorization/has-permission';
import {
  moduleOf,
  type RecordHome,
  type TimelineScopes,
} from '../common/authorization/record-links';
import type { ReassignEntity } from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule, type Prisma } from '../generated/prisma/client';

export type ActivityHome = RecordHome;

/**
 * Activities whose home the reader may see. Used to open an entry for edit or
 * delete, and by nothing that lists across records. With no scope at all the
 * empty OR matches nothing.
 */
export function visibleWhere(
  scopes: TimelineScopes,
): Prisma.ActivityWhereInput {
  const branches: Prisma.ActivityWhereInput[] = [];
  if (scopes.leads) branches.push({ lead: { is: scopes.leads } });
  if (scopes.deals) branches.push({ deal: { is: scopes.deals } });
  if (scopes.contacts) {
    branches.push({ leadId: null, contact: { is: scopes.contacts } });
  }
  if (scopes.accounts) {
    branches.push({ leadId: null, account: { is: scopes.accounts } });
  }
  return { OR: branches };
}

type ActionUser = Pick<AuthUser, 'id' | 'companyRole' | 'permissions'>;

/**
 * What the reader may do with an entry (5.5). Nothing when the home is
 * archived or a converted lead (`homeReadOnly`); otherwise it needs
 * ACTIVITIES.edit and edit on the home's module. Edit: the author only.
 * Delete: the author, or someone with Delete on the home's module.
 */
export function activityActions(
  user: ActionUser,
  home: ReassignEntity,
  authorId: string,
  homeReadOnly: boolean,
): { edit: boolean; delete: boolean } {
  const module = moduleOf(home);
  const canChange =
    !homeReadOnly &&
    hasPermission(user, PermissionModule.ACTIVITIES, 'edit') &&
    hasPermission(user, module, 'edit');
  const own = authorId === user.id;
  return {
    edit: canChange && own,
    delete: canChange && (own || hasPermission(user, module, 'delete')),
  };
}

/** Whether the person may delete an entry whose home they can already change. */
export function mayDelete(
  user: ActionUser,
  home: ReassignEntity,
  authorId: string,
): boolean {
  return authorId === user.id || hasPermission(user, moduleOf(home), 'delete');
}
