import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { QuotationSettingsManagement } from "@/components/settings/quotations/QuotationSettingsManagement";

export default function QuotationSettingsPage() {
  return (
    <PermissionGate
      module="QUOTATIONS"
      action="configure"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <QuotationSettingsManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
