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
import { versionLabel } from "@/lib/quotations";
import {
  useCreateQuotationLinkMutation,
  useTurnOffQuotationLinkMutation,
} from "@/store/api/quotationsApi";
import type { QuotationDetail } from "@/types";

export type LinkChange = "REPLACE" | "OFF";

function LinkBody({
  quotation,
  mode,
  onBusy,
  onClose,
}: {
  quotation: QuotationDetail;
  mode: LinkChange;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const [replace, replacing] = useCreateQuotationLinkMutation();
  const [turnOff, turningOff] = useTurnOffQuotationLinkMutation();
  const [error, setError] = useState("");
  const pending = replacing.isLoading || turningOff.isLoading;
  const off = mode === "OFF";

  async function confirm() {
    if (pending) return;
    setError("");
    onBusy(true);
    try {
      const arg = { id: quotation.id, dealId: quotation.deal.id };
      if (off) await turnOff(arg).unwrap();
      else await replace(arg).unwrap();
      toast.success(off ? "Link turned off" : "New link made");
      onClose();
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "Could not change the link. Try again.",
      );
    } finally {
      onBusy(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {off ? "Turn off the link?" : "Make a new link?"}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {off
            ? `The online link for ${versionLabel(quotation.number, quotation.version)} stops working at once. The client can no longer read or accept it online. You can make a new one later.`
            : "The old link stops working at once. Copy the new link and send it to the client."}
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
        <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
        <Button
          type="button"
          variant={off ? "destructive" : "default"}
          disabled={pending}
          onClick={() => void confirm()}
        >
          {pending ? "Saving…" : off ? "Turn off link" : "Make new link"}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/** Confirms replacing or turning off a quotation's online link. Stays mounted and is driven by `open`. */
export function QuotationLinkDialog({
  open,
  session,
  value,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  /** Keep it set until `onExited`. */
  value: { quotation: QuotationDetail; mode: LinkChange } | null;
  onClose: () => void;
  onExited: () => void;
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
        {value ? (
          <LinkBody
            key={session}
            quotation={value.quotation}
            mode={value.mode}
            onBusy={setBusy}
            onClose={onClose}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
