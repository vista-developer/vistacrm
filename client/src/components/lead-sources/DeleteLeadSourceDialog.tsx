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
import { useDeleteLeadSourceMutation } from "@/store/api/leadSourcesApi";
import { isApiError } from "@/lib/api-error";
import type { LeadSource } from "@/types";

/** Stays mounted and is driven by `open`; keep `source` set until `onExited`. */
export function DeleteLeadSourceDialog({
  open,
  session,
  source,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  source: LeadSource | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [deleteSource, { isLoading }] = useDeleteLeadSourceMutation();
  const submitting = useRef(false);
  // Tied to the opening it came from, so it never shows for another one.
  const [errorState, setErrorState] = useState<{
    session: number;
    message: string;
  } | null>(null);
  const error = errorState?.session === session ? errorState.message : null;

  async function confirm() {
    if (!source || submitting.current) return;
    submitting.current = true;
    setErrorState(null);
    try {
      await deleteSource(source.id).unwrap();
      toast.success(`${source.name} deleted`);
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This lead source no longer exists.");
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
          <AlertDialogTitle>Delete {source?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be removed from the list. This cannot be undone.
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
            {isLoading ? "Deleting…" : "Delete source"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
