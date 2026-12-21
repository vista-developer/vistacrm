import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ProformaDetailView } from "@/components/proformas/ProformaDetailView";
import { Skeleton } from "@/components/ui/skeleton";

export default async function ProformaDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PermissionGate
      module="PROFORMAS"
      action="view"
      fallback={<AccessDenied />}
    >
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <ProformaDetailView key={id} id={id} />
      </Suspense>
    </PermissionGate>
  );
}
