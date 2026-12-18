import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { RemindersManagement } from "@/components/settings/reminders/RemindersManagement";

export default function ReminderSettingsPage() {
  return (
    <PermissionGate
      module="REMINDERS"
      action="view"
      fallback={<AccessDenied />}
    >
      <ContentSurface>
        <RemindersManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
