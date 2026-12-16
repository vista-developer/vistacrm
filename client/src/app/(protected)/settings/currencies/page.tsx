import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { CurrenciesManagement } from "@/components/settings/currencies/CurrenciesManagement";

export default function CurrenciesPage() {
  return (
    <PermissionGate
      module="SETTINGS"
      action="configure"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <CurrenciesManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
