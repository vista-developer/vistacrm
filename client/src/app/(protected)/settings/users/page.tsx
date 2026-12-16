import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { UsersManagement } from "@/components/users/UsersManagement";
import { Skeleton } from "@/components/ui/skeleton";

export default function UsersPage() {
  return (
    <PermissionGate module="USERS" action="view" fallback={<AccessDenied />}>
      <ContentSurface>
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <UsersManagement />
        </Suspense>
      </ContentSurface>
    </PermissionGate>
  );
}
