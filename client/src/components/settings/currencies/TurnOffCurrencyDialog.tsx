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
import { isApiError } from "@/lib/api-error";
import { useTurnOffCurrencyMutation } from "@/store/api/settingsApi";

/** Stays mounted and is driven by `open`; keep `code` set until `onExited`. */
export function TurnOffCurrencyDialog({
  open,
  code,
  onClose,
  onExited,
}: {
  open: boolean;
  code: string | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [turnOff, { isLoading }] = useTurnOffCurrencyMutation();
  const [errorState, setErrorState] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const error = errorState && errorState.code === code ? errorState.message : null;

  async function confirm() {
    if (!code) return;
    setErrorState(null);
    try {
      await turnOff(code).unwrap();
      toast.success(`${code} turned off`);
      onClose();
    } catch (err) {
      setErrorState({
        code,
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
          <AlertDialogTitle>Turn off {code}?</AlertDialogTitle>
          <AlertDialogDescription>
            Deals that use {code} keep it. It can&apos;t be chosen for other
            deals.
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
            {isLoading ? "Turning off…" : "Turn off"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
