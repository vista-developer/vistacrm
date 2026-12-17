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
import { followUpTitle } from "@/lib/follow-ups";
import { useDeleteFollowUpMutation } from "@/store/api/followUpsApi";
import type { FollowUpItem } from "@/types";

function DeleteBody({
  item,
  onClose,
  onDeleted,
  onBusyChange,
}: {
  item: FollowUpItem;
  onClose: () => void;
  onDeleted: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [remove, { isLoading }] = useDeleteFollowUpMutation();
  const [error, setError] = useState("");

  async function confirm() {
    if (isLoading) return;
    setError("");
    onBusyChange(true);
    try {
      await remove({ id: item.id, record: item.record }).unwrap();
      toast.success("Follow-up deleted");
      onDeleted();
      onClose();
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "Could not delete the follow-up. Try again.",
      );
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete this follow-up?</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">
          {followUpTitle(item)} will be permanently deleted. To keep a record
          that it was planned, cancel it instead.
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
          {isLoading ? "Deleting…" : "Delete follow-up"}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/**
 * "Delete this follow-up?" Stays mounted and is driven by `open`; keep `item` set until
 * `onExited`. The body is keyed by `session`, so an old error never shows in a reopened dialog.
 */
export function DeleteFollowUpDialog({
  open,
  session,
  item,
  onClose,
  onDeleted,
  onExited,
}: {
  open: boolean;
  session: number;
  item: FollowUpItem | null;
  onClose: () => void;
  /** The row is gone, and its menu button with it: focus has to go elsewhere. */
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
        {item ? (
          <DeleteBody
            key={session}
            item={item}
            onClose={onClose}
            onDeleted={onDeleted}
            onBusyChange={setBusy}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
