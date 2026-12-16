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
import { isUnused, usagePhrase } from "@/components/tags/tag-usage";
import { useDeleteTagMutation } from "@/store/api/tagsApi";
import { isApiError } from "@/lib/api-error";
import type { ManagedTag } from "@/types";

/**
 * Confirms deleting `tag`, a snapshot taken when the dialog opened (the numbers shown are the
 * ones the person agreed to). Stays mounted and is driven by `open`; keep `tag` set until `onExited`.
 */
export function DeleteTagDialog({
  open,
  session,
  tag,
  onClose,
  onExited,
  onMergeInstead,
}: {
  open: boolean;
  session: number;
  tag: ManagedTag | null;
  onClose: () => void;
  onExited: () => void;
  /** Offered when the tag is in use and merging is allowed. */
  onMergeInstead: (tag: ManagedTag) => void;
}) {
  const [deleteTag, { isLoading }] = useDeleteTagMutation();
  const submitting = useRef(false);
  const [errorState, setErrorState] = useState<{
    session: number;
    message: string;
  } | null>(null);
  const error = errorState?.session === session ? errorState.message : null;

  async function confirm() {
    if (!tag || submitting.current) return;
    submitting.current = true;
    setErrorState(null);
    try {
      await deleteTag(tag.id).unwrap();
      toast.success(`${tag.name} deleted`);
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This tag no longer exists.");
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

  const unused = tag ? isUnused(tag.usage) : true;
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
          <AlertDialogTitle>Delete {tag?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {tag && !unused
              ? `It will be removed from ${usagePhrase(tag.usage)}, archived ones included. This cannot be undone.`
              : "No company, contact, lead or deal uses it. This cannot be undone."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {tag && !unused && tag.actions.merge ? (
          <div>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              disabled={isLoading}
              onClick={() => onMergeInstead(tag)}
            >
              Merge it into another tag instead
            </Button>
          </div>
        ) : null}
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
            {isLoading ? "Deleting…" : "Delete tag"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
