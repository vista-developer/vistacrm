"use client";

import { useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import {
  SendDocumentForm,
  SendOptionsGate,
} from "@/components/documents/SendDocumentForm";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { pdfFileName, versionLabel } from "@/lib/quotations";
import {
  useGetQuotationQuery,
  useQuotationSendOptionsQuery,
  useSendQuotationMutation,
} from "@/store/api/quotationsApi";
import type { QuotationDetail } from "@/types";

function SendBody({
  quotation,
  onClose,
  onReload,
  onBusyChange,
  onDownload,
  onMarkSent,
}: {
  quotation: QuotationDetail;
  onClose: () => void;
  onReload: () => void;
  onBusyChange: (busy: boolean) => void;
  onDownload: () => void;
  onMarkSent: () => void;
}) {
  const query = useQuotationSendOptionsQuery(quotation.id, {
    refetchOnMountOrArgChange: true,
  });
  const [send] = useSendQuotationMutation();
  return (
    <SendOptionsGate query={query} onClose={onClose}>
      {(options) => (
        <SendDocumentForm
          options={options}
          accountName={quotation.deal.accountName}
          fileName={pdfFileName(quotation.number, quotation.version)}
          label={`Sending ${versionLabel(quotation.number, quotation.version)}`}
          withLink
          linkHint="The email gets a button to view and accept the quotation."
          paymentHint="After the client accepts, they can pay on a secure Stripe page."
          onSend={async (body) => {
            await send({
              id: quotation.id,
              dealId: quotation.deal.id,
              updatedAt: quotation.updatedAt,
              body,
            }).unwrap();
            toast.success("Quotation sent");
          }}
          onClose={onClose}
          onReload={onReload}
          onBusyChange={onBusyChange}
          onDownload={onDownload}
          onMarkSent={onMarkSent}
        />
      )}
    </SendOptionsGate>
  );
}

/**
 * "Send quotation": choose the contacts (only people of the company the sender may see), edit
 * the subject and message, and send the PDF by email. Stays mounted and is driven by `open`; the
 * body is keyed by `session`, so each opening starts fresh. Without email set up it offers the
 * PDF download and Mark as sent instead of Send. Errors show inside the dialog, which stays open.
 * The form itself is `SendDocumentForm`, shared with proformas.
 */
export function SendQuotationDialog({
  open,
  session,
  quotation: opened,
  onClose,
  onExited,
  onReload,
  onDownload,
  onMarkSent,
}: {
  open: boolean;
  session: number;
  /** Keep it set until `onExited`. */
  quotation: QuotationDetail | null;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
  onDownload: () => void;
  onMarkSent: () => void;
}) {
  const [busy, setBusy] = useState(false);
  // A failed send changes the stored `updatedAt`; read the live copy so a retry sends the
  // fresh stamp, not the one captured when the dialog opened.
  const { currentData: live } = useGetQuotationQuery(opened?.id ?? skipToken);
  const quotation = live ?? opened;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <ScrollDialogContent showCloseButton={!busy} className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {quotation
              ? `Send ${versionLabel(quotation.number, quotation.version)}`
              : "Send quotation"}
          </DialogTitle>
          <DialogDescription>
            The PDF is attached. Replies go to your email.
          </DialogDescription>
        </DialogHeader>
        {quotation ? (
          <SendBody
            key={session}
            quotation={quotation}
            onClose={onClose}
            onReload={onReload}
            onBusyChange={setBusy}
            onDownload={onDownload}
            onMarkSent={onMarkSent}
          />
        ) : null}
      </ScrollDialogContent>
    </Dialog>
  );
}
