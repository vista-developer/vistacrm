import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { QuotationTemplateEditor } from "@/components/settings/quotation-templates/QuotationTemplateEditor";

export default async function QuotationTemplateEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PermissionGate
      module="QUOTATIONS"
      action="configure"
      fallback={<AccessDenied />}
    >
      <QuotationTemplateEditor key={id} id={id} />
    </PermissionGate>
  );
}
