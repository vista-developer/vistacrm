"use client";

import { useEffect } from "react";
import { useAppDispatch } from "@/store";
import { DASHBOARD_FOCUS_FLOOR_MS } from "@/lib/constants";
import { dashboardApi } from "@/store/api/dashboardApi";

/**
 * Reloads the dashboard when the browser tab is shown again, but not within
 * `DASHBOARD_FOCUS_FLOOR_MS` of the last successful load. No timer. It invalidates the
 * `Dashboard` tag, so the main call and only the chart that is currently shown reload together.
 */
export function useDashboardFocusRefetch(loadedAt: number | undefined) {
  const dispatch = useAppDispatch();
  useEffect(() => {
    if (loadedAt === undefined) return;
    const onShown = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - loadedAt < DASHBOARD_FOCUS_FLOOR_MS) return;
      dispatch(dashboardApi.util.invalidateTags(["Dashboard"]));
    };
    window.addEventListener("focus", onShown);
    document.addEventListener("visibilitychange", onShown);
    return () => {
      window.removeEventListener("focus", onShown);
      document.removeEventListener("visibilitychange", onShown);
    };
  }, [loadedAt, dispatch]);
}
