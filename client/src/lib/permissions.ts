import type { MeResponse, PermissionAction, PermissionModule } from "@/types";

/** UX only. The API enforces every permission. */
export function can(
  me: MeResponse | undefined,
  module: PermissionModule,
  action: PermissionAction,
): boolean {
  if (!me) return false;
  if (me.isSuperAdmin) return true;
  return me.permissions[module]?.[action] === true;
}
