import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { ProformasManagement } from "@/components/proformas/ProformasManagement";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProformasPage() {
  return (
    <PermissionGate
      module="PROFORMAS"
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
        <ProformasManagement />
      </Suspense>
    </PermissionGate>
  );
}
