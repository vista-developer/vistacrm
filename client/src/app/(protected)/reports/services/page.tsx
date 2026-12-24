import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ServiceWorkReportView } from "@/components/reports/ServiceWorkReportView";
import { ReportsLayout } from "@/components/reports/ReportsLayout";
import { Skeleton } from "@/components/ui/skeleton";

export default function ServiceReportPage() {
  const view = <ServiceWorkReportView />;
  return (
    <PermissionGate module="REPORTS" action="view" fallback={<AccessDenied />}>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <ReportsLayout>
          <PermissionGate module="CLIENT_SERVICES" action="view" fallback={<AccessDenied />}>{view}</PermissionGate>
        </ReportsLayout>
      </Suspense>
    </PermissionGate>
  );
}
