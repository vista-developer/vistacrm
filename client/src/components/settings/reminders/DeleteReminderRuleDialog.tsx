"use client";

import { useRef, useState } from "react";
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
import { describeRule } from "@/lib/reminders";
import { useDeleteReminderRuleMutation } from "@/store/api/remindersApi";
import type { ReminderRuleItem } from "@/types";

/**
 * Confirms deleting `rule`, a snapshot taken when the dialog opened. Stays mounted and is driven
 * by `open`; keep `rule` set until `onExited`.
 */
export function DeleteReminderRuleDialog({
  open,
  session,
  rule,
  onClose,
  onExited,
  onReload,
}: {
  open: boolean;
  session: number;
  rule: ReminderRuleItem | null;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
}) {
  const [remove, { isLoading }] = useDeleteReminderRuleMutation();
  const submitting = useRef(false);
  const [errorState, setErrorState] = useState<{
    session: number;
    message: string;
    stale: boolean;
  } | null>(null);
  const error = errorState?.session === session ? errorState : null;

  async function confirm() {
    if (!rule || submitting.current) return;
    submitting.current = true;
    setErrorState(null);
    try {
      await remove({ id: rule.id, version: rule.version }).unwrap();
      toast.success("Reminder deleted");
      onClose();
    } catch (failure) {
      if (isApiError(failure) && failure.status === 404) {
        toast.error("This reminder no longer exists.");
        onClose();
        return;
      }
      setErrorState({
        session,
        message: isApiError(failure)
          ? failure.message
          : "Something went wrong. Try again.",
        stale: isApiError(failure) && failure.status === 409,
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
          <AlertDialogTitle>Delete this reminder?</AlertDialogTitle>
          <AlertDialogDescription>
            {rule ? `${describeRule(rule)}. ` : ""}Reminders not sent yet are
            cancelled. Ones already sent stay.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div aria-live="polite">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center gap-3">
                {error.message}
                {error.stale ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onReload();
                      onClose();
                    }}
                  >
                    Reload
                  </Button>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isLoading}>Cancel</AlertDialogCancel>
          <Button variant="destructive" onClick={confirm} disabled={isLoading}>
            {isLoading ? "Deleting…" : "Delete"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
