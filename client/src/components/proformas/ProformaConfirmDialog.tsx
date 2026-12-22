"use client";

import { useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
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
import {
  useCancelProformaMutation,
  useClearProformaPaidMutation,
  useDeleteProformaMutation,
  useGetProformaQuery,
  useMarkProformaSentMutation,
} from "@/store/api/proformasApi";
import type { ProformaDetail } from "@/types";

export type ProformaConfirmMode =
  | "MARK_SENT"
  | "CANCEL"
  | "CLEAR_PAID"
  | "DELETE";

type Props = {
  mode: ProformaConfirmMode;
  proforma: ProformaDetail;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onReload: () => void;
  onDeleted: (proforma: ProformaDetail) => void;
};

const TEXT: Record<
  ProformaConfirmMode,
  {
    title: (number: string) => string;
    description: (number: string) => string;
    confirm: string;
    pending: string;
    done: string;
    failed: string;
    destructive: boolean;
  }
> = {
  MARK_SENT: {
    title: (number) => `Mark ${number} as sent?`,
    description: () =>
      "Use this when you sent the PDF yourself. The proforma can't be changed afterwards. To change it, cancel it and make a new one.",
    confirm: "Mark as sent",
    pending: "Saving…",
    done: "Marked as sent",
    failed: "Could not mark as sent. Try again.",
    destructive: false,
  },
  CANCEL: {
    title: (number) => `Cancel ${number}?`,
    description: (number) =>
      `The client can no longer pay it. This can't be undone. The number ${number} stays used.`,
    confirm: "Cancel proforma",
    pending: "Cancelling…",
    done: "Proforma cancelled",
    failed: "Could not cancel the proforma. Try again.",
    destructive: true,
  },
  CLEAR_PAID: {
    title: () => "Clear the paid mark?",
    description: (number) =>
      `${number} will show as unpaid again. Use this when it was marked as paid by mistake. A client that became active stays active and a won deal stays won.`,
    confirm: "Clear the paid mark",
    pending: "Saving…",
    done: "Paid mark cleared",
    failed: "Could not clear the paid mark. Try again.",
    destructive: false,
  },
  DELETE: {
    title: () => "Delete this draft?",
    description: (number) =>
      `${number} will be deleted. This can't be undone. The number is not reused.`,
    confirm: "Delete",
    pending: "Deleting…",
    done: "Draft deleted",
    failed: "Could not delete the draft. Try again.",
    destructive: true,
  },
};

function ConfirmBody({
  mode,
  proforma,
  onBusy,
  onClose,
  onReload,
  onDeleted,
}: Props) {
  const text = TEXT[mode];
  const [markSent] = useMarkProformaSentMutation();
  const [cancel] = useCancelProformaMutation();
  const [clearPaid] = useClearProformaPaidMutation();
  const [remove] = useDeleteProformaMutation();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{
    message: string;
    stale: boolean;
  } | null>(null);
  const dealId = proforma.deal.id;
  const quotationId = proforma.quotation?.id ?? null;

  async function confirm() {
    if (pending) return;
    setFailure(null);
    setPending(true);
    onBusy(true);
    try {
      if (mode === "MARK_SENT") {
        await markSent({
          id: proforma.id,
          dealId,
          updatedAt: proforma.updatedAt,
        }).unwrap();
      } else if (mode === "CANCEL") {
        await cancel({ id: proforma.id, dealId, quotationId }).unwrap();
      } else if (mode === "CLEAR_PAID") {
        await clearPaid({ id: proforma.id, dealId, quotationId }).unwrap();
      } else {
        await remove({ id: proforma.id, dealId, quotationId }).unwrap();
      }
      toast.success(text.done);
      onClose();
      if (mode === "DELETE") onDeleted(proforma);
    } catch (error) {
      setFailure(
        isApiError(error)
          ? {
              message: error.message,
              stale: [404, 412].includes(error.status),
            }
          : { message: text.failed, stale: false },
      );
    } finally {
      setPending(false);
      onBusy(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{text.title(proforma.number)}</AlertDialogTitle>
        <AlertDialogDescription>
          {text.description(proforma.number)}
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
        <AlertDialogCancel disabled={pending}>
          {mode === "CANCEL" ? "Keep it" : "Cancel"}
        </AlertDialogCancel>
        <Button
          type="button"
          variant={text.destructive ? "destructive" : "default"}
          disabled={pending}
          onClick={() => void confirm()}
        >
          {pending ? text.pending : text.confirm}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/**
 * One confirmation for Mark as sent, Cancel proforma, Clear the paid mark and Delete draft. Stays
 * mounted and is driven by `open`; the body is keyed by `session`, so each opening starts fresh. It
 * reads the live proforma so a retry sends the fresh `updatedAt`.
 */
export function ProformaConfirmDialog({
  open,
  session,
  value,
  onClose,
  onExited,
  onReload,
  onDeleted,
}: {
  open: boolean;
  session: number;
  value: { proforma: ProformaDetail; mode: ProformaConfirmMode } | null;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
  onDeleted: (proforma: ProformaDetail) => void;
}) {
  const [busy, setBusy] = useState(false);
  const { currentData: live } = useGetProformaQuery(
    value?.proforma.id ?? skipToken,
  );
  const proforma = live ?? value?.proforma ?? null;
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
        {value && proforma ? (
          <ConfirmBody
            key={session}
            mode={value.mode}
            proforma={proforma}
            onBusy={setBusy}
            onClose={onClose}
            onReload={onReload}
            onDeleted={onDeleted}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
