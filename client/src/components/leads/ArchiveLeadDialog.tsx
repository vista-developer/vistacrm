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
import { useArchiveLeadMutation } from "@/store/api/leadsApi";
import { isApiError } from "@/lib/api-error";

/** Stays mounted and is driven by `open`; keep `lead` set until `onExited`. */
export function ArchiveLeadDialog({
  open,
  lead,
  onClose,
  onExited,
}: {
  open: boolean;
  lead: { id: string; name: string } | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [archive, { isLoading }] = useArchiveLeadMutation();
  // Tied to the lead it came from, so it never shows for another record.
  const [errorState, setErrorState] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const error =
    errorState && errorState.id === lead?.id ? errorState.message : null;

  async function confirm() {
    if (!lead) return;
    setErrorState(null);
    try {
      await archive(lead.id).unwrap();
      toast.success(`${lead.name} archived`);
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This lead no longer exists.");
        onClose();
        return;
      }
      setErrorState({
        id: lead.id,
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
          <AlertDialogTitle>Archive {lead?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be hidden from lists until someone unarchives it. Notes and
            files stay, but cannot be changed while it is archived.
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
            {isLoading ? "Archiving…" : "Archive lead"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
