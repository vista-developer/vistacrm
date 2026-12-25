import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { IntegrationsOverview } from "@/components/integrations/IntegrationsOverview";
import { ContentSurface } from "@/components/layout/ContentSurface";

export default function IntegrationsPage() {
  return (
    <PermissionGate
      module="INTEGRATIONS"
      action="view"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <IntegrationsOverview />
      </ContentSurface>
    </PermissionGate>
  );
}
