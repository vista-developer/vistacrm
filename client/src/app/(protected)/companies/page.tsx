import { Suspense } from "react";
import { AccountsManagement } from "@/components/accounts/AccountsManagement";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { Skeleton } from "@/components/ui/skeleton";

export default function AccountsPage() {
  return (
    <PermissionGate module="ACCOUNTS" action="view" fallback={<AccessDenied />}>
      <Suspense
        fallback={
          <ListPageLayout>
            <div className="p-4 lg:p-6">
              <Skeleton className="h-64 w-full" />
            </div>
          </ListPageLayout>
        }
      >
        <AccountsManagement />
      </Suspense>
    </PermissionGate>
  );
}
