import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { PackagesManagement } from "@/components/catalog/PackagesManagement";
import { ContentSurface } from "@/components/layout/ContentSurface";

export default function PackagesPage() {
  return (
    <PermissionGate module="CATALOG" action="view" fallback={<AccessDenied />}>
      <ContentSurface>
        <PackagesManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
