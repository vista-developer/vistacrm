import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { TagsManagement } from "@/components/tags/TagsManagement";
import { Skeleton } from "@/components/ui/skeleton";

export default function TagsPage() {
  return (
    <PermissionGate module="LEADS" action="configure" fallback={<AccessDenied />}>
      <ContentSurface>
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <TagsManagement />
        </Suspense>
      </ContentSurface>
    </PermissionGate>
  );
}
