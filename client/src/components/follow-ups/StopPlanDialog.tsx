"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { isApiError } from "@/lib/api-error";
import { pluralize } from "@/lib/ownership";
import { useStopFollowUpPlanMutation } from "@/store/api/followUpsApi";

function StopBody({
  leadId,
  left,
  onClose,
  onBusyChange,
}: {
  leadId: string;
  /** Steps still to do: the open one and the ones waiting. */
  left: number;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [stop, { isLoading }] = useStopFollowUpPlanMutation();
  const [error, setError] = useState("");

  async function confirm() {
    if (isLoading) return;
    setError("");
    onBusyChange(true);
    try {
      await stop(leadId).unwrap();
      toast.success("Follow-up plan stopped");
      onClose();
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "Could not stop the plan. Try again.",
      );
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Stop the follow-up plan?</AlertDialogTitle>
        <AlertDialogDescription>
          The {pluralize(left, "step", "steps")} left{" "}
          {left === 1 ? "is" : "are"} cancelled. Follow-ups you added stay.
        </AlertDialogDescription>
      </AlertDialogHeader>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isLoading}>Keep the plan</AlertDialogCancel>
        <Button
          type="button"
          variant="destructive"
          disabled={isLoading}
          onClick={() => void confirm()}
        >
          {isLoading ? "Stopping…" : "Stop plan"}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/**
 * "Stop the follow-up plan?" Stays mounted and is driven by `open`; keep `target` set until
 * `onExited`. The body is keyed by `session`.
 */
export function StopPlanDialog({
  open,
  session,
  target,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  target: { leadId: string; left: number } | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <AlertDialogContent>
        {target ? (
          <StopBody
            key={session}
            leadId={target.leadId}
            left={target.left}
            onClose={onClose}
            onBusyChange={setBusy}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
