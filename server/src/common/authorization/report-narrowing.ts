import type { PermissionModule } from '../../generated/prisma/client';
import type { AuthUser } from '../types/auth-user';
import { ownerScope, type ScopeFilter } from './owner-scope';

/**
 * What a report adds to a read method's own scope (plan 26 B.5.2). Both parts
 * only narrow: `alsoScope` is the reader's scope in a second module (Reports),
 * `ownerIds` is the staff filter of the page. They are ANDed beside the
 * method's own scope key, never in place of it. The dashboard passes nothing.
 */
export type ReportNarrowing = {
  alsoScope?: PermissionModule | undefined;
  ownerIds?: readonly string[] | undefined;
};

/**
 * The where-fragments of a narrowing on one owner field, to be put inside an
 * `AND`. An empty `ownerIds` list matches nothing (narrower, never wider).
 */
export function narrowingClauses<F extends string>(
  user: AuthUser,
  narrowing: ReportNarrowing | undefined,
  field: F,
): ScopeFilter<F>[] {
  const clauses: ScopeFilter<F>[] = [];
  if (narrowing === undefined) return clauses;
  if (narrowing.alsoScope !== undefined) {
    clauses.push(ownerScope(user, narrowing.alsoScope, field));
  }
  if (narrowing.ownerIds !== undefined) {
    clauses.push({
      [field]: { in: [...narrowing.ownerIds] },
    } as ScopeFilter<F>);
  }
  return clauses;
}
