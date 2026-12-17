"use client";

import { useState } from "react";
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
import { useDeleteFileMutation } from "@/store/api/attachmentsApi";
import type { RecordFile } from "@/types";

function DeleteBody({
  file,
  onBusy,
  onClose,
}: {
  file: RecordFile;
  onBusy: (busy: boolean) => void;
  onClose: (deleted: boolean) => void;
}) {
  const [error, setError] = useState("");
  const [remove, { isLoading }] = useDeleteFileMutation();

  async function confirm() {
    if (isLoading) return;
    setError("");
    onBusy(true);
    try {
      await remove({
        entity: file.home.entity,
        id: file.home.id,
        fileId: file.id,
      }).unwrap();
      onClose(true);
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "Could not delete the file. Try again.",
      );
    } finally {
      onBusy(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete this file?</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">
          {file.fileName} will be permanently deleted. This cannot be undone.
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
          {isLoading ? "Deleting…" : "Delete file"}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/** The confirmation before a file is removed for good. `onClose(true)` after a delete. */
export function DeleteFileDialog({
  file,
  onClose,
}: {
  file: RecordFile | null;
  onClose: (deleted: boolean) => void;
}) {
  // Kept until the dialog has gone, so it does not turn blank while closing.
  const [shown, setShown] = useState(file);
  if (file && file !== shown) setShown(file);
  // Closing while it is being saved would hide the result.
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog
      open={file !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose(false);
      }}
    >
      <AlertDialogContent>
        {shown && (
          <DeleteBody
            key={shown.id}
            file={shown}
            onBusy={setBusy}
            onClose={onClose}
          />
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
