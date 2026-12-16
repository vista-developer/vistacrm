"use client";

import { toast } from "sonner";
import { useUnarchiveAccountMutation } from "@/store/api/accountsApi";
import { isApiError } from "@/lib/api-error";

/** Unarchive needs no confirmation: returns a handler that toasts the outcome. */
export function useUnarchiveAccount() {
  const [unarchive, { isLoading }] = useUnarchiveAccountMutation();

  async function run(account: { id: string; name: string }) {
    try {
      await unarchive(account.id).unwrap();
      toast.success(`${account.name} unarchived`);
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  return { unarchive: run, isLoading };
}
