import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { ProformaSettingsManagement } from "@/components/settings/proformas/ProformaSettingsManagement";

export default function ProformaSettingsPage() {
  return (
    <PermissionGate
      module="PROFORMAS"
      action="configure"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <ProformaSettingsManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
