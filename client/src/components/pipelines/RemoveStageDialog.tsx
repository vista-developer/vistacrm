"use client";

import { useRef, useState } from "react";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useRemoveStageMutation } from "@/store/api/pipelinesApi";
import { isApiError } from "@/lib/api-error";
import type { PipelineStage } from "@/types";

/** Stays mounted and is driven by `open`; keep `stage` set until `onExited`. */
export function RemoveStageDialog({
  open,
  session,
  pipelineId,
  stage,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  pipelineId: string | null;
  stage: PipelineStage | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [removeStage, { isLoading }] = useRemoveStageMutation();
  const submitting = useRef(false);
  // Tied to the opening it came from, so it never shows for another one.
  const [errorState, setErrorState] = useState<{
    session: number;
    message: string;
  } | null>(null);
  const error = errorState?.session === session ? errorState.message : null;

  async function confirm() {
    if (!stage || !pipelineId || submitting.current) return;
    submitting.current = true;
    setErrorState(null);
    try {
      await removeStage({ pipelineId, stageId: stage.id }).unwrap();
      toast.success(`${stage.name} removed`);
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This stage no longer exists.");
        onClose();
        return;
      }
      setErrorState({
        session,
        message: isApiError(err)
          ? err.message
          : "Something went wrong. Try again.",
      });
    } finally {
      submitting.current = false;
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (isLoading) return;
        if (!next) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) {
          setErrorState(null);
          onExited();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {stage?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be taken off the list. This cannot be undone. A stage with
            deals in it cannot be removed.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div aria-live="polite">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isLoading}>Cancel</AlertDialogCancel>
          <Button variant="destructive" onClick={confirm} disabled={isLoading}>
            {isLoading ? "Removing…" : "Remove stage"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
