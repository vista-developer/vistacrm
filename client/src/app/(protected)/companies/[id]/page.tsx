import { AccountDetailView } from "@/components/accounts/AccountDetailView";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";

export default async function AccountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PermissionGate module="ACCOUNTS" action="view" fallback={<AccessDenied />}>
      <AccountDetailView id={id} />
    </PermissionGate>
  );
}
