"use client";

import { toast } from "sonner";
import { useUnarchiveDealMutation } from "@/store/api/dealsApi";
import { isApiError } from "@/lib/api-error";

/** Unarchive needs no confirmation: returns a handler that toasts the outcome. */
export function useUnarchiveDeal() {
  const [unarchive, { isLoading }] = useUnarchiveDealMutation();

  async function run(deal: { id: string; title: string }) {
    try {
      await unarchive(deal.id).unwrap();
      toast.success(`${deal.title} unarchived`);
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  return { unarchive: run, isLoading };
}
