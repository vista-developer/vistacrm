import { ClientDetailView } from "@/components/clients/ClientDetailView";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";

export default async function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PermissionGate module="ACCOUNTS" action="view" fallback={<AccessDenied />}>
      <ClientDetailView id={id} />
    </PermissionGate>
  );
}
