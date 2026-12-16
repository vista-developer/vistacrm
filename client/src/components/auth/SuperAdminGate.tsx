"use client";

import type { ReactNode } from "react";
import { useGetMeQuery } from "@/store/api/authApi";

/** UX only. Hides UI for non-Super-Admins; the API enforces `@SuperAdminOnly()`. */
export function SuperAdminGate({
  fallback,
  children,
}: {
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const { data: me } = useGetMeQuery();
  if (!me) return null;
  return <>{me.isSuperAdmin ? children : (fallback ?? null)}</>;
}
