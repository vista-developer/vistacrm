/**
 * Report reach and links (plan 26 B.5.3). Pure. A figure is limited by the
 * module's scope AND the `REPORTS` scope; the list a figure opens applies only
 * the module's scope. When the Reports reach is narrower than the module's, the
 * links must carry the owner ids that make the list's total equal the figure.
 */
import {
  narrowestScope,
  reachOf,
  type Reach,
} from '../common/authorization/narrowest-scope';
import { scopeUserIds } from '../common/authorization/owner-scope';
import { MAX_LIST_FILTER_ITEMS } from '../common/transforms';
import { PermissionModule, PermissionScope } from '../generated/prisma/client';
import type { AuthUser } from '../common/types/auth-user';

type ScopeUser = Pick<
  AuthUser,
  'id' | 'companyRole' | 'permissions' | 'teamScopeUserIds'
>;

/** Mirrored in client/src/types/index.ts. */
export type ReportLinks = {
  /** Owner (or assignee) ids every link must carry; null = no extra owner filter. */
  ownerIds: string[] | null;
  /** False only when the ids would be more than 50: the page then shows figures without links. */
  exact: boolean;
};

/** How far the figure reaches: the narrowest of Reports and the modules it needs. */
export function reportReach(
  user: ScopeUser,
  modules: readonly PermissionModule[],
): Reach {
  return narrowestScope(user, [PermissionModule.REPORTS, ...modules]);
}

/**
 * The owner ids a figure's links must carry. `queryIds` is the page's staff
 * filter (null or empty: none). Per-person rows link with that one person's id
 * on their own, whatever this says.
 */
export function reportLinks(
  user: ScopeUser,
  modules: readonly PermissionModule[],
  queryIds: readonly string[] | null | undefined,
): ReportLinks {
  const asked =
    queryIds === null || queryIds === undefined ? [] : [...queryIds];
  const reportsNotNarrower =
    reportReach(user, modules) === narrowestScope(user, modules);
  if (reportsNotNarrower) {
    return { ownerIds: asked.length === 0 ? null : asked, exact: true };
  }
  const reachable = scopeUserIds(user, PermissionModule.REPORTS);
  // Narrower than the module means the Reports scope is not the whole company.
  if (reachable === null) {
    return { ownerIds: asked.length === 0 ? null : asked, exact: true };
  }
  const ids =
    asked.length === 0
      ? reachable
      : reachable.filter((id) => asked.includes(id));
  // Nobody left, or too many to carry: a link without an owner filter would open every record.
  if (ids.length === 0 || ids.length > MAX_LIST_FILTER_ITEMS) {
    return { ownerIds: [], exact: false };
  }
  return { ownerIds: ids, exact: true };
}

/**
 * The Money report is for readers whose billing reach is Team or Company
 * (Super Admin always). Someone who sees only their own billing may not open
 * it. Pure; the export routes go through `ReportsService.money`, so they share it.
 */
export function canSeeMoneyReport(user: ScopeUser): boolean {
  return reachOf(user, PermissionModule.BILLING) !== PermissionScope.OWN;
}
