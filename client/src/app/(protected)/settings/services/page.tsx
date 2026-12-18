import { AccessDenied } from "@/components/auth/AccessDenied";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ServicesManagement } from "@/components/catalog/ServicesManagement";
import { ContentSurface } from "@/components/layout/ContentSurface";

export default function ServicesPage() {
  return (
    <PermissionGate module="CATALOG" action="view" fallback={<AccessDenied />}>
      <ContentSurface>
        <ServicesManagement />
      </ContentSurface>
    </PermissionGate>
  );
}
