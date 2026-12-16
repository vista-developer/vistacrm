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
import { useArchiveAccountMutation } from "@/store/api/accountsApi";
import { isApiError } from "@/lib/api-error";

/** Stays mounted and is driven by `open` so it animates; keep `account` set until `onExited`. */
export function ArchiveAccountDialog({
  open,
  account,
  onClose,
  onExited,
}: {
  open: boolean;
  account: { id: string; name: string } | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [archive, { isLoading }] = useArchiveAccountMutation();
  // Tied to the account it came from, so it never shows for another record.
  const [errorState, setErrorState] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const error =
    errorState && errorState.id === account?.id ? errorState.message : null;

  async function confirm() {
    if (!account) return;
    setErrorState(null);
    try {
      await archive(account.id).unwrap();
      toast.success(`${account.name} archived`);
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This company no longer exists.");
        onClose();
        return;
      }
      setErrorState({
        id: account.id,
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
          <AlertDialogTitle>Archive {account?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be hidden from lists until someone unarchives it.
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
            {isLoading ? "Archiving…" : "Archive company"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
