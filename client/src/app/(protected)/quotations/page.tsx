import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { QuotationsManagement } from "@/components/quotations/QuotationsManagement";
import { Skeleton } from "@/components/ui/skeleton";

export default function QuotationsPage() {
  return (
    <PermissionGate
      module="QUOTATIONS"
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
        <QuotationsManagement />
      </Suspense>
    </PermissionGate>
  );
}
