import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { ServicesManagement } from "@/components/services/ServicesManagement";
import { Skeleton } from "@/components/ui/skeleton";

export default function ServicesPage() {
  return (
    <PermissionGate
      module="CLIENT_SERVICES"
      action="view"
      fallback={<AccessDenied />}
    >
      <Suspense
        fallback={
          <ListPageLayout>
            <div className="p-4 lg:p-6">
              <Skeleton className="h-64 w-full" />
            </div>
          </ListPageLayout>
        }
      >
        <ServicesManagement />
      </Suspense>
    </PermissionGate>
  );
}
