"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { useCancelEngagementMutation } from "@/store/api/billingApi";
import type { EngagementDetail } from "@/types";

/** Stays mounted and is driven by `open`; keep `engagement` set until `onExited`. */
export function CancelSetupDialog({
  open,
  engagement,
  onClose,
  onExited,
}: {
  open: boolean;
  engagement: EngagementDetail | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [cancel, { isLoading }] = useCancelEngagementMutation();
  const [errorState, setErrorState] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const error =
    errorState && errorState.id === engagement?.id ? errorState.message : null;

  async function confirm() {
    if (!engagement) return;
    setErrorState(null);
    try {
      await cancel({
        id: engagement.id,
        dealId: engagement.deal.id,
        accountId: engagement.account.id,
        version: engagement.updatedAt,
      }).unwrap();
      toast.success(`Setup of ${engagement.account.name} cancelled`);
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This setup no longer exists.");
        onClose();
        return;
      }
      setErrorState({
        id: engagement.id,
        message: isApiError(err)
          ? err.status === 412
            ? "Someone changed this setup. Close this and reload the page."
            : err.message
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
          <AlertDialogTitle>
            Cancel the setup of {engagement?.account.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            The first period and the chosen services are removed. The proforma
            stays and can be sent or cancelled as before.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div aria-live="polite">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription role="alert">{error}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isLoading}>Keep it</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={() => void confirm()}
            disabled={isLoading}
          >
            {isLoading ? "Cancelling…" : "Cancel setup"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
