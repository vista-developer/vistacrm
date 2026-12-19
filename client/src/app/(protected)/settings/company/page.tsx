import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { CompanySettingsManagement } from "@/components/settings/company/CompanySettingsManagement";

export default function CompanySettingsPage() {
  return (
    <PermissionGate
      module="SETTINGS"
      action="configure"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <CompanySettingsManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
