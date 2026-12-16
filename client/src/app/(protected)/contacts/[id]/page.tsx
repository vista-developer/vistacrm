import { ContactDetailView } from "@/components/contacts/ContactDetailView";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";

export default async function ContactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PermissionGate module="CONTACTS" action="view" fallback={<AccessDenied />}>
      <ContactDetailView id={id} />
    </PermissionGate>
  );
}
