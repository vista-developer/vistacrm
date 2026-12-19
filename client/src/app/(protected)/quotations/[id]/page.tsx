import { Suspense } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { QuotationDetailView } from "@/components/quotations/QuotationDetailView";
import { Skeleton } from "@/components/ui/skeleton";

export default async function QuotationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PermissionGate
      module="QUOTATIONS"
      action="view"
      fallback={<AccessDenied />}
    >
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <QuotationDetailView key={id} id={id} />
      </Suspense>
    </PermissionGate>
  );
}
