"use client";

import { useGetMeQuery } from "@/store/api/authApi";
import type { PermissionModule } from "@/types";

const RANK = { OWN: 0, TEAM: 1, COMPANY: 2 } as const;

/**
 * Whether the "Assigned to" filter exists for this reader: their reach (the narrowest of the
 * modules a list needs) is wider than their own records. UX only; the API scopes the rows.
 */
export function useOwnerFilterAccess(modules: PermissionModule[]): {
  showOwnerFilter: boolean;
  myId: string | undefined;
} {
  const { data: me } = useGetMeQuery();
  const myId = me?.user.id;
  if (!me) return { showOwnerFilter: false, myId };
  if (me.isSuperAdmin) return { showOwnerFilter: true, myId };
  let narrowest: number | undefined;
  for (const name of modules) {
    const scope = me.permissions[name]?.scope;
    if (!scope) return { showOwnerFilter: false, myId };
    narrowest = Math.min(narrowest ?? RANK.COMPANY, RANK[scope]);
  }
  return { showOwnerFilter: narrowest !== undefined && narrowest > RANK.OWN, myId };
}
