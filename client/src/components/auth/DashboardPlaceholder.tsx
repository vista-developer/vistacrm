"use client";

import { Badge } from "@/components/ui/badge";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { useGetMeQuery } from "@/store/api/authApi";

/** Temporary dashboard (feature 02, D16). Replaced by feature 26. The page title lives in AppHeader. */
export function DashboardPlaceholder() {
  const { data: me } = useGetMeQuery();
  if (!me) return null;

  return (
    <ContentSurface className="flex max-w-xl flex-col gap-3">
      <div>
        <h2 className="text-base font-semibold">Signed in as {me.user.name}</h2>
        <p className="text-sm text-muted-foreground">{me.user.email}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Role</span>
        {me.isSuperAdmin ? (
          <Badge>Super Admin</Badge>
        ) : (
          <span className="font-medium">{me.role.name}</span>
        )}
      </div>
    </ContentSurface>
  );
}
