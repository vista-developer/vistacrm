"use client";

import { useState } from "react";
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
import {
  useGetTaxInvoiceSendOptionsQuery,
  useSendTaxInvoiceMutation,
} from "@/store/api/billingApi";
import type {
  QuotationSendOptions,
  TaxInvoiceSendOptions,
  TaxInvoiceView,
} from "@/types";

/** Contacts of this company with an email. Billing contacts are ticked by default (from the server). */
function toSendOptions(options: TaxInvoiceSendOptions): QuotationSendOptions {
  return {
    mailConfigured: options.mailConfigured,
    contacts: options.contacts.flatMap((contact) =>
      contact.email
        ? [
            {
              id: contact.id,
              name: contact.name,
              email: contact.email,
              isPrimary: false,
              isBillingContact: contact.isBillingContact,
            },
          ]
        : [],
    ),
    defaultContactIds: options.defaultContactIds,
    subject: options.subject,
    message: options.message,
    senderEmail: "",
    canLink: false,
  };
}

function SendBody({
  invoice,
  cycleId,
  accountName,
  onClose,
  onBusyChange,
  onDownload,
}: {
  invoice: TaxInvoiceView;
  cycleId: string;
  accountName: string;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
  onDownload: () => void;
}) {
  const query = useGetTaxInvoiceSendOptionsQuery(invoice.id, {
    refetchOnMountOrArgChange: true,
  });
  const [send] = useSendTaxInvoiceMutation();
  return (
    <SendOptionsGate
      query={{
        data: query.data ? toSendOptions(query.data) : undefined,
        isLoading: query.isLoading,
        isFetching: query.isFetching,
        isError: query.isError,
        refetch: query.refetch,
      }}
      onClose={onClose}
    >
      {(options) => (
        <SendDocumentForm
          options={options}
          accountName={accountName}
          fileName={invoice.fileName}
          label={`Sending tax invoice ${invoice.invoiceNumber}`}
          offerCopy={false}
          onSend={async (body) => {
            await send({
              id: invoice.id,
              cycleId,
              body: {
                contactIds: body.contactIds,
                subject: body.subject,
                message: body.message,
              },
            }).unwrap();
            toast.success("Tax invoice sent");
          }}
          onClose={onClose}
          onReload={() => void query.refetch()}
          onBusyChange={onBusyChange}
          onDownload={onDownload}
        />
      )}
    </SendOptionsGate>
  );
}

/**
 * "Email tax invoice": the shared send form with the standard text, which can be changed each
 * time. Without email set up it offers Download. Each opening starts fresh.
 */
export function SendTaxInvoiceDialog({
  open,
  session,
  cycleId,
  accountName,
  invoice,
  onClose,
  onExited,
  onDownload,
}: {
  open: boolean;
  session: number;
  cycleId: string;
  accountName: string;
  /** Keep it set until `onExited`. */
  invoice: TaxInvoiceView | null;
  onClose: () => void;
  onExited: () => void;
  onDownload: (invoice: TaxInvoiceView) => void;
}) {
  const [busy, setBusy] = useState(false);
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
            {invoice ? `Email tax invoice ${invoice.invoiceNumber}` : "Email tax invoice"}
          </DialogTitle>
          <DialogDescription>
            The PDF is attached. Replies go to your email.
          </DialogDescription>
        </DialogHeader>
        {invoice ? (
          <SendBody
            key={session}
            invoice={invoice}
            cycleId={cycleId}
            accountName={accountName}
            onClose={onClose}
            onBusyChange={setBusy}
            onDownload={() => onDownload(invoice)}
          />
        ) : null}
      </ScrollDialogContent>
    </Dialog>
  );
}
