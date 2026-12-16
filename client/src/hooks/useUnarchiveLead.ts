"use client";

import { toast } from "sonner";
import { useUnarchiveLeadMutation } from "@/store/api/leadsApi";
import { isApiError } from "@/lib/api-error";

/** Unarchive needs no confirmation: returns a handler that toasts the outcome. */
export function useUnarchiveLead() {
  const [unarchive, { isLoading }] = useUnarchiveLeadMutation();

  async function run(lead: { id: string; name: string }) {
    try {
      await unarchive(lead.id).unwrap();
      toast.success(`${lead.name} unarchived`);
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  return { unarchive: run, isLoading };
}
