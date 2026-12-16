"use client";

import { toast } from "sonner";
import { useUnarchiveContactMutation } from "@/store/api/contactsApi";
import { isApiError } from "@/lib/api-error";

/** Unarchive needs no confirmation: returns a handler that toasts the outcome. */
export function useUnarchiveContact() {
  const [unarchive, { isLoading }] = useUnarchiveContactMutation();

  async function run(contact: { id: string; name: string }) {
    try {
      await unarchive(contact.id).unwrap();
      toast.success(`${contact.name} unarchived`);
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  return { unarchive: run, isLoading };
}
