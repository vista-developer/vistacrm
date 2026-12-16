import { DealDetailView } from "@/components/deals/DealDetailView";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";

export default async function DealDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PermissionGate module="DEALS" action="view" fallback={<AccessDenied />}>
      <DealDetailView key={id} id={id} />
    </PermissionGate>
  );
}
