import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { TaxInvoicesManagement } from "@/components/billing/TaxInvoicesManagement";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { Skeleton } from "@/components/ui/skeleton";

export default function TaxInvoicesPage() {
  return (
    <PermissionGate module="BILLING" action="view" fallback={<AccessDenied />}>
      <Suspense
        fallback={
          <ListPageLayout>
            <div className="p-4 lg:p-6">
              <Skeleton className="h-64 w-full" />
            </div>
          </ListPageLayout>
        }
      >
        <TaxInvoicesManagement />
      </Suspense>
    </PermissionGate>
  );
}
