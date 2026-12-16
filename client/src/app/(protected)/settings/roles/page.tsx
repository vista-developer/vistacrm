import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { SuperAdminGate } from "@/components/auth/SuperAdminGate";
import { RolesManagement } from "@/components/roles/RolesManagement";
import { Skeleton } from "@/components/ui/skeleton";

export default function RolesPage() {
  return (
    <SuperAdminGate fallback={<AccessDenied />}>
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
        <RolesManagement />
      </Suspense>
    </SuperAdminGate>
  );
}
