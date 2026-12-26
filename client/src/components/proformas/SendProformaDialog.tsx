"use client";

import { useState } from "react";
import Link from "next/link";
import { skipToken } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import {
  SendDocumentForm,
  SendOptionsGate,
} from "@/components/documents/SendDocumentForm";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePermission } from "@/hooks/usePermission";
import { proformaPdfFileName } from "@/lib/proformas";
import {
  useGetProformaQuery,
  useProformaSendOptionsQuery,
  useSendProformaMutation,
} from "@/store/api/proformasApi";
import type { ProformaDetail } from "@/types";

function SendBody({
  proforma,
  onClose,
  onReload,
  onBusyChange,
  onDownload,
  onMarkSent,
}: {
  proforma: ProformaDetail;
  onClose: () => void;
  onReload: () => void;
  onBusyChange: (busy: boolean) => void;
  onDownload: () => void;
  onMarkSent: () => void;
}) {
  const query = useProformaSendOptionsQuery(proforma.id, {
    refetchOnMountOrArgChange: true,
  });
  const [send] = useSendProformaMutation();
  const canOpenSettings = usePermission("SETTINGS", "configure");
  return (
    <SendOptionsGate query={query} onClose={onClose}>
      {(options) => (
        <SendDocumentForm
          options={options}
          accountName={proforma.deal.accountName}
          fileName={proformaPdfFileName(proforma.number)}
          label={`Sending ${proforma.number}`}
          withLink
          linkLabel="Add the online link"
          linkHint={({ payOnline }) =>
            payOnline
              ? "The client can view the proforma and pay by card."
              : "The client can view the proforma and the bank details."
          }
          paymentHint="The client pays by card on a secure Stripe page."
          notice={({ payOnline }) =>
            // With no bank details and no online payment the client has no way to see how to pay.
            !proforma.hasBankDetails && !payOnline ? (
              <Alert>
                <AlertDescription>
                  The client will not see how to pay. No bank details are saved
                  yet.
                  {canOpenSettings ? (
                    <>
                      {" "}
                      <Link
                        href="/settings/company"
                        className="font-medium underline underline-offset-4"
                      >
                        Add them in Settings &gt; Company profile
                      </Link>
                      .
                    </>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null
          }
          onSend={async (body) => {
            await send({
              id: proforma.id,
              dealId: proforma.deal.id,
              updatedAt: proforma.updatedAt,
              body,
            }).unwrap();
            toast.success("Proforma sent");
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
 * "Send proforma": the shared send form (contacts, subject, message, copy to me) around the
 * proforma's PDF. Stays mounted and is driven by `open`; the body is keyed by `session`, so each
 * opening starts fresh. Reads the live proforma so a retry sends the fresh `updatedAt`.
 */
export function SendProformaDialog({
  open,
  session,
  proforma: opened,
  onClose,
  onExited,
  onReload,
  onDownload,
  onMarkSent,
}: {
  open: boolean;
  session: number;
  /** Keep it set until `onExited`. */
  proforma: ProformaDetail | null;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
  onDownload: () => void;
  onMarkSent: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const { currentData: live } = useGetProformaQuery(opened?.id ?? skipToken);
  const proforma = live ?? opened;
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
            {proforma ? `Send ${proforma.number}` : "Send proforma"}
          </DialogTitle>
          <DialogDescription>
            The PDF is attached. Replies go to your email.
          </DialogDescription>
        </DialogHeader>
        {proforma ? (
          <SendBody
            key={session}
            proforma={proforma}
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
