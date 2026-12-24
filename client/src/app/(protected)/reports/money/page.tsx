import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { MoneyTabGate } from "@/components/reports/MoneyTabGate";
import { MoneyReportView } from "@/components/reports/MoneyReportView";
import { ReportsLayout } from "@/components/reports/ReportsLayout";
import { Skeleton } from "@/components/ui/skeleton";

export default function MoneyReportPage() {
  const view = (
    <MoneyTabGate>
      <MoneyReportView />
    </MoneyTabGate>
  );
  return (
    <PermissionGate module="REPORTS" action="view" fallback={<AccessDenied />}>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <ReportsLayout>
          <PermissionGate module="BILLING" action="view" fallback={<AccessDenied />}><PermissionGate module="DEALS" action="view" fallback={<AccessDenied />}>{view}</PermissionGate></PermissionGate>
        </ReportsLayout>
      </Suspense>
    </PermissionGate>
  );
}
