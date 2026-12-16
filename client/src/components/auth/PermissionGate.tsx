"use client";

import type { ReactNode } from "react";
import { usePermission } from "@/hooks/usePermission";
import type { PermissionAction, PermissionModule } from "@/types";

/** UX only. Hides UI the user cannot use; the API enforces the permission. */
export function PermissionGate({
  module,
  action,
  fallback,
  children,
}: {
  module: PermissionModule;
  action: PermissionAction;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const allowed = usePermission(module, action);
  return <>{allowed ? children : (fallback ?? null)}</>;
}
