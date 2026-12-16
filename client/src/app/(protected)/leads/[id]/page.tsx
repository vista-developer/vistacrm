import { LeadDetailView } from "@/components/leads/LeadDetailView";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PermissionGate module="LEADS" action="view" fallback={<AccessDenied />}>
      <LeadDetailView key={id} id={id} />
    </PermissionGate>
  );
}
