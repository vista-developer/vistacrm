import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { FollowUpPlanManagement } from "@/components/settings/follow-ups/FollowUpPlanManagement";

export default function FollowUpSettingsPage() {
  return (
    <PermissionGate
      module="SETTINGS"
      action="configure"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <FollowUpPlanManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
