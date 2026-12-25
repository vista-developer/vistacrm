import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { MetaIntegrationManagement } from "@/components/integrations/MetaIntegrationManagement";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Skeleton } from "@/components/ui/skeleton";

export default function MetaIntegrationPage() {
  return (
    <PermissionGate
      module="INTEGRATIONS"
      action="view"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <MetaIntegrationManagement />
        </Suspense>
      </ContentSurface>
    </PermissionGate>
  );
}
