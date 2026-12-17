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
import { ACTIVITY_NOUN } from "@/lib/activities";
import { useDeleteActivityMutation } from "@/store/api/activitiesApi";
import type { TimelineActivity } from "@/types";

function DeleteBody({
  activity,
  onClose,
  onDeleted,
  onBusyChange,
}: {
  activity: TimelineActivity;
  onClose: () => void;
  onDeleted: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const noun = ACTIVITY_NOUN[activity.type];
  const [remove, { isLoading }] = useDeleteActivityMutation();
  const [error, setError] = useState("");

  async function confirm() {
    if (isLoading) return;
    setError("");
    onBusyChange(true);
    try {
      await remove(activity.id).unwrap();
      toast.success(`${noun.charAt(0).toUpperCase()}${noun.slice(1)} deleted`);
      onDeleted();
      onClose();
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : `Could not delete the ${noun}. Try again.`,
      );
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete this {noun}?</AlertDialogTitle>
        <AlertDialogDescription>
          It will be permanently deleted.
        </AlertDialogDescription>
      </AlertDialogHeader>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isLoading}>Cancel</AlertDialogCancel>
        <Button
          type="button"
          variant="destructive"
          disabled={isLoading}
          onClick={() => void confirm()}
        >
          {isLoading ? "Deleting…" : `Delete ${noun}`}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/**
 * "Delete this call?" Stays mounted and is driven by `open`; keep `activity` set until
 * `onExited`. The body is keyed by `session`, so an old error never shows in a reopened dialog.
 */
export function DeleteActivityDialog({
  open,
  session,
  activity,
  onClose,
  onDeleted,
  onExited,
}: {
  open: boolean;
  session: number;
  activity: TimelineActivity | null;
  onClose: () => void;
  /** The entry is gone, and its menu button with it: focus has to go elsewhere. */
  onDeleted: () => void;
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
        {activity ? (
          <DeleteBody
            key={session}
            activity={activity}
            onClose={onClose}
            onDeleted={onDeleted}
            onBusyChange={setBusy}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
