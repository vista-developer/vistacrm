"use client";

import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { SignedCopyField } from "@/components/quotations/SignedCopyField";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSignedCopyUpload } from "@/hooks/useSignedCopyUpload";
import { checkSignedCopy } from "@/lib/attachments";
import { versionLabel } from "@/lib/quotations";
import type { QuotationDetail } from "@/types";

function SignedCopyForm({
  quotation,
  onClose,
  onBusyChange,
}: {
  quotation: QuotationDetail;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { upload, sending, percent } = useSignedCopyUpload();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState("");
  const submitting = useRef(false);
  const replacing = quotation.online.signedFile !== null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFailure("");
    if (!file) {
      setError("Choose the signed file");
      return;
    }
    const problem = checkSignedCopy(file);
    if (problem) {
      setError(problem);
      return;
    }
    submitting.current = true;
    onBusyChange(true);
    try {
      const message = await upload(quotation.id, quotation.deal.id, file);
      if (message) {
        setFailure(message);
        return;
      }
      toast.success(replacing ? "Signed copy replaced" : "Signed copy added");
      onClose();
    } finally {
      submitting.current = false;
      onBusyChange(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <SignedCopyField
        label="Signed copy"
        error={error}
        disabled={sending}
        uploadPercent={sending ? percent : null}
        onPick={(picked) => {
          setFile(picked);
          setError(picked ? checkSignedCopy(picked) : null);
        }}
      />
      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={sending} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={sending}>
          {sending ? "Uploading…" : replacing ? "Replace" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Adds or replaces the signed paper copy of an accepted quotation. Stays mounted and is driven by
 * `open`; the form is keyed by `session` so each opening starts empty.
 */
export function SignedCopyDialog({
  open,
  session,
  quotation,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  /** Keep it set until `onExited`. */
  quotation: QuotationDetail | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const replacing = quotation?.online.signedFile != null;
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
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>
            {replacing ? "Replace the signed copy" : "Add the signed copy"}
          </DialogTitle>
          <DialogDescription>
            {quotation
              ? `The copy the client signed on paper for ${versionLabel(quotation.number, quotation.version)}.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {quotation ? (
          <SignedCopyForm
            key={session}
            quotation={quotation}
            onClose={onClose}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
