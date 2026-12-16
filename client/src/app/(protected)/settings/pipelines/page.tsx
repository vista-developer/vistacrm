import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { StagesManagement } from "@/components/pipelines/StagesManagement";

export default function PipelinesPage() {
  return (
    <PermissionGate module="DEALS" action="configure" fallback={<AccessDenied />}>
      <ContentSurface>
        <StagesManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
