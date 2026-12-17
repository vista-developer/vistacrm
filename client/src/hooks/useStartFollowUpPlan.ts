"use client";

import { useRef } from "react";
import { toast } from "sonner";
import { isApiError } from "@/lib/api-error";
import { useStartFollowUpPlanMutation } from "@/store/api/followUpsApi";

/**
 * Starts the automatic follow-up plan on a lead, from Day 1. A second call while the first runs
 * does nothing. The server's reason is shown when it refuses (the plan is turned off, or the
 * lead's status does not allow one).
 */
export function useStartFollowUpPlan(leadId: string) {
  const [start, { isLoading }] = useStartFollowUpPlanMutation();
  const busy = useRef(false);

  async function run() {
    if (busy.current) return;
    busy.current = true;
    try {
      await start(leadId).unwrap();
      toast.success("Follow-up plan started");
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "Could not start the plan. Try again.",
      );
    } finally {
      busy.current = false;
    }
  }

  return { start: run, isStarting: isLoading };
}
