import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { MetaConnectCallback } from "@/components/integrations/MetaConnectCallback";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Skeleton } from "@/components/ui/skeleton";

export default function MetaConnectCallbackPage() {
  return (
    <PermissionGate
      module="INTEGRATIONS"
      action="configure"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <MetaConnectCallback />
        </Suspense>
      </ContentSurface>
    </PermissionGate>
  );
}
