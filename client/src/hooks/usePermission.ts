"use client";

import { useGetMeQuery } from "@/store/api/authApi";
import { can } from "@/lib/permissions";
import type { PermissionAction, PermissionModule } from "@/types";

export function usePermission(
  module: PermissionModule,
  action: PermissionAction,
): boolean {
  const { data: me } = useGetMeQuery();
  return can(me, module, action);
}
