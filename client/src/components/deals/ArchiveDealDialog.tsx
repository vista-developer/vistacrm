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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useArchiveDealMutation } from "@/store/api/dealsApi";
import { isApiError } from "@/lib/api-error";

/** Stays mounted and is driven by `open`; keep `deal` set until `onExited`. */
export function ArchiveDealDialog({
  open,
  deal,
  onClose,
  onExited,
}: {
  open: boolean;
  deal: { id: string; title: string } | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [archive, { isLoading }] = useArchiveDealMutation();
  // Tied to the deal it came from, so it never shows for another record.
  const [errorState, setErrorState] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const error =
    errorState && errorState.id === deal?.id ? errorState.message : null;

  async function confirm() {
    if (!deal) return;
    setErrorState(null);
    try {
      await archive(deal.id).unwrap();
      toast.success(`${deal.title} archived`);
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This deal no longer exists.");
        onClose();
        return;
      }
      setErrorState({
        id: deal.id,
        message: isApiError(err)
          ? err.message
          : "Something went wrong. Try again.",
      });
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
          <AlertDialogTitle>Archive {deal?.title}?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be hidden from the board and lists until someone unarchives
            it. It cannot be changed or moved while it is archived.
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
            {isLoading ? "Archiving…" : "Archive deal"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
