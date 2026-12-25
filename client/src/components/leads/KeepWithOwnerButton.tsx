"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isApiError } from "@/lib/api-error";
import { useKeepLeadOwnerMutation } from "@/store/api/leadsApi";

/**
 * "Keep with <owner>": the holding person keeps this automatic lead, so it no longer needs
 * assigning. Reassigning (the lead menu) clears the marker too.
 */
export function KeepWithOwnerButton({
  leadId,
  ownerName,
}: {
  leadId: string;
  ownerName: string;
}) {
  const [keep, { isLoading }] = useKeepLeadOwnerMutation();

  async function onKeep() {
    try {
      await keep(leadId).unwrap();
      toast.success(`Kept with ${ownerName}`);
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isLoading}
      onClick={() => void onKeep()}
    >
      {isLoading ? "Keeping…" : `Keep with ${ownerName}`}
    </Button>
  );
}
