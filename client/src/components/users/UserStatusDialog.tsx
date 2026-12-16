"use client";

import { HandOverDialog } from "@/components/ownership/HandOverDialog";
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
import { useReactivateUserMutation } from "@/store/api/usersApi";
import { isApiError } from "@/lib/api-error";
import type { UserSummary } from "@/types";

export type UserStatusMode = "deactivate" | "reactivate";

export function UserStatusDialog({
  user,
  mode,
  onClose,
}: {
  user: UserSummary;
  mode: UserStatusMode;
  onClose: () => void;
}) {
  return mode === "deactivate" ? (
    <HandOverDialog user={user} onClose={onClose} deactivateFirst />
  ) : (
    <ReactivateUserDialog user={user} onClose={onClose} />
  );
}

function ReactivateUserDialog({
  user,
  onClose,
}: {
  user: UserSummary;
  onClose: () => void;
}) {
  const [reactivate, { isLoading: reactivating }] = useReactivateUserMutation();
  const [error, setError] = useState<string | null>(null);
  const isLoading = reactivating;

  async function confirm() {
    setError(null);
    try {
      await reactivate(user.id).unwrap();
      toast.success(`${user.name} reactivated`);
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This user no longer exists.");
        onClose();
        return;
      }
      setError(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (isLoading) return;
        if (!next) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reactivate {user.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            They can sign in again. A user who never set a password returns to
            Invited.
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
          <Button onClick={confirm} disabled={isLoading}>
            {isLoading ? "Saving…" : "Reactivate user"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
