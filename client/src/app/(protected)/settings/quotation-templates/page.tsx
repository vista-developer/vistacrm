import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { QuotationTemplatesManagement } from "@/components/settings/quotation-templates/QuotationTemplatesManagement";

export default function QuotationTemplatesPage() {
  return (
    <PermissionGate
      module="QUOTATIONS"
      action="configure"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <QuotationTemplatesManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
