import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { LeadSourcesManagement } from "@/components/lead-sources/LeadSourcesManagement";
import { ContentSurface } from "@/components/layout/ContentSurface";

export default function LeadSourcesPage() {
  return (
    <PermissionGate module="LEADS" action="configure" fallback={<AccessDenied />}>
      <ContentSurface>
        <LeadSourcesManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
