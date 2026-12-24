"use client";

import type { ReactNode } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { visibleReportTabs } from "@/lib/reports";
import { useGetMeQuery } from "@/store/api/authApi";

/** UX only: shows the Money report only when the Money tab is one the reader may open. */
export function MoneyTabGate({ children }: { children: ReactNode }) {
  const { data: me } = useGetMeQuery();
  const allowed = visibleReportTabs(me).some((tab) => tab.key === "money");
  return allowed ? <>{children}</> : <AccessDenied />;
}
