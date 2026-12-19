"use client";

import { useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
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
import {
  useGetQuotationQuery,
  useMarkQuotationSentMutation,
} from "@/store/api/quotationsApi";
import type { QuotationDetail } from "@/types";

function MarkSentBody({
  quotation,
  onBusy,
  onClose,
  onReload,
}: {
  quotation: QuotationDetail;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onReload: () => void;
}) {
  const [markSent, { isLoading }] = useMarkQuotationSentMutation();
  const [failure, setFailure] = useState<{ message: string; stale: boolean } | null>(
    null,
  );
  const label = versionLabel(quotation.number, quotation.version);

  async function confirm() {
    if (isLoading) return;
    setFailure(null);
    onBusy(true);
    try {
      await markSent({
        id: quotation.id,
        dealId: quotation.deal.id,
        updatedAt: quotation.updatedAt,
      }).unwrap();
      toast.success("Marked as sent");
      onClose();
    } catch (error) {
      setFailure(
        isApiError(error)
          ? {
              message: error.message,
              stale: [404, 409, 412].includes(error.status),
            }
          : { message: "Could not mark as sent. Try again.", stale: false },
      );
    } finally {
      onBusy(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Mark {label} as sent?</AlertDialogTitle>
        <AlertDialogDescription>
          Use this when you sent the PDF yourself. The quotation can&apos;t be
          changed afterwards; revise it to make changes.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {failure.message}
              {failure.stale ? (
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
        <Button type="button" disabled={isLoading} onClick={() => void confirm()}>
          {isLoading ? "Saving…" : "Mark as sent"}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/** Confirms "Mark as sent" (the PDF was sent by hand). Stays mounted and is driven by `open`. */
export function MarkSentDialog({
  open,
  session,
  quotation: opened,
  onClose,
  onExited,
  onReload,
}: {
  open: boolean;
  session: number;
  quotation: QuotationDetail | null;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
}) {
  const [busy, setBusy] = useState(false);
  // Read the live copy so a retry after a failed attempt sends the fresh `updatedAt`.
  const { currentData: live } = useGetQuotationQuery(opened?.id ?? skipToken);
  const quotation = live ?? opened;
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
          <MarkSentBody
            key={session}
            quotation={quotation}
            onBusy={setBusy}
            onClose={onClose}
            onReload={onReload}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
