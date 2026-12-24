import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { SalesReportView } from "@/components/reports/SalesReportView";
import { ReportsLayout } from "@/components/reports/ReportsLayout";
import { Skeleton } from "@/components/ui/skeleton";

export default function SalesReportPage() {
  const view = <SalesReportView />;
  return (
    <PermissionGate module="REPORTS" action="view" fallback={<AccessDenied />}>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <ReportsLayout>
          <PermissionGate module="LEADS" action="view" fallback={<PermissionGate module="DEALS" action="view" fallback={<AccessDenied />}>{view}</PermissionGate>}>{view}</PermissionGate>
        </ReportsLayout>
      </Suspense>
    </PermissionGate>
  );
}
