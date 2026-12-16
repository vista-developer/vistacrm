import { Suspense } from "react";
import { LeadsManagement } from "@/components/leads/LeadsManagement";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { Skeleton } from "@/components/ui/skeleton";

export default function LeadsPage() {
  return (
    <PermissionGate module="LEADS" action="view" fallback={<AccessDenied />}>
      <Suspense
        fallback={
          <ListPageLayout>
            <div className="p-4 lg:p-6">
              <Skeleton className="h-64 w-full" />
            </div>
          </ListPageLayout>
        }
      >
        <LeadsManagement />
      </Suspense>
    </PermissionGate>
  );
}
