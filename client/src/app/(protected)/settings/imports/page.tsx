import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ImportsManagement } from "@/components/imports/ImportsManagement";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Skeleton } from "@/components/ui/skeleton";

export default function ImportsPage() {
  return (
    <PermissionGate module="IMPORTS" action="view" fallback={<AccessDenied />}>
      <ContentSurface>
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <ImportsManagement />
        </Suspense>
      </ContentSurface>
    </PermissionGate>
  );
}
