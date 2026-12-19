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
import { versionLabel } from "@/lib/quotations";
import { useDeleteQuotationMutation } from "@/store/api/quotationsApi";
import type { QuotationDetail } from "@/types";

function DeleteBody({
  quotation,
  onBusy,
  onClose,
  onDeleted,
}: {
  quotation: QuotationDetail;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onDeleted: (quotation: QuotationDetail) => void;
}) {
  const [remove, { isLoading }] = useDeleteQuotationMutation();
  const [error, setError] = useState("");

  async function confirm() {
    if (isLoading) return;
    setError("");
    onBusy(true);
    try {
      await remove({ id: quotation.id, dealId: quotation.deal.id }).unwrap();
      toast.success("Draft deleted");
      onClose();
      onDeleted(quotation);
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "Could not delete the draft. Try again.",
      );
    } finally {
      onBusy(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
        <AlertDialogDescription>
          {versionLabel(quotation.number, quotation.version)} will be deleted.
          This can&apos;t be undone. The number is not reused.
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
        <Button
          type="button"
          variant="destructive"
          disabled={isLoading}
          onClick={() => void confirm()}
        >
          {isLoading ? "Deleting…" : "Delete"}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/** Confirms deleting a draft. Stays mounted and is driven by `open`; `onDeleted` runs after the delete. */
export function DeleteQuotationDialog({
  open,
  session,
  quotation,
  onClose,
  onExited,
  onDeleted,
}: {
  open: boolean;
  session: number;
  quotation: QuotationDetail | null;
  onClose: () => void;
  onExited: () => void;
  onDeleted: (quotation: QuotationDetail) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <AlertDialogContent>
        {quotation ? (
          <DeleteBody
            key={session}
            quotation={quotation}
            onBusy={setBusy}
            onClose={onClose}
            onDeleted={onDeleted}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
