import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { AuditLogManagement } from "@/components/audit/AuditLogManagement";
import { Skeleton } from "@/components/ui/skeleton";

export default function AuditLogPage() {
  return (
    <PermissionGate module="AUDIT_LOG" action="view" fallback={<AccessDenied />}>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <AuditLogManagement />
      </Suspense>
    </PermissionGate>
  );
}
