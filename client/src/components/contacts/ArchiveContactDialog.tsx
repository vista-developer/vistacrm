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
import { useArchiveContactMutation } from "@/store/api/contactsApi";
import { isApiError } from "@/lib/api-error";

type ArchivableContact = {
  id: string;
  name: string;
  isPrimary: boolean;
  isBillingContact: boolean;
  account: { name: string } | null;
};

function rolesNote(contact: ArchivableContact): string | null {
  const roles = [
    contact.isPrimary ? "primary" : null,
    contact.isBillingContact ? "billing" : null,
  ].filter(Boolean);
  if (roles.length === 0) return null;
  return `They will also stop being the ${roles.join(" and ")} contact for ${contact.account?.name ?? "their company"}.`;
}

/** Stays mounted and is driven by `open`; keep `contact` set until `onExited`. */
export function ArchiveContactDialog({
  open,
  contact,
  onClose,
  onExited,
}: {
  open: boolean;
  contact: ArchivableContact | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [archive, { isLoading }] = useArchiveContactMutation();
  // Tied to the contact it came from, so it never shows for another record.
  const [errorState, setErrorState] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const error =
    errorState && errorState.id === contact?.id ? errorState.message : null;
  const note = contact ? rolesNote(contact) : null;

  async function confirm() {
    if (!contact) return;
    setErrorState(null);
    try {
      await archive(contact.id).unwrap();
      toast.success(`${contact.name} archived`);
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This contact no longer exists.");
        onClose();
        return;
      }
      setErrorState({
        id: contact.id,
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
          <AlertDialogTitle>Archive {contact?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            They will be hidden from lists until someone unarchives them.
            {note ? ` ${note}` : null}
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
            {isLoading ? "Archiving…" : "Archive contact"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
