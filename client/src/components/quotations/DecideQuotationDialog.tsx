"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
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
import { Label } from "@/components/ui/label";
import { SignedCopyField } from "@/components/quotations/SignedCopyField";
import { useSignedCopyUpload } from "@/hooks/useSignedCopyUpload";
import { checkSignedCopy } from "@/lib/attachments";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api-error";
import { QUOTATION_DECISION_NOTE_MAX_LENGTH } from "@/lib/constants";
import { versionLabel } from "@/lib/quotations";
import { useDecideQuotationMutation } from "@/store/api/quotationsApi";
import type { QuotationDetail } from "@/types";

export type DecideMode = "ACCEPTED" | "REJECTED";

function DecideForm({
  quotation,
  mode,
  onClose,
  onReload,
  onBusyChange,
}: {
  quotation: QuotationDetail;
  mode: DecideMode;
  onClose: () => void;
  onReload: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const uid = useId();
  const [decide] = useDecideQuotationMutation();
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; stale: boolean } | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const accept = mode === "ACCEPTED";
  const { upload, sending, percent } = useSignedCopyUpload();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  // Set once the quotation is accepted: from then on only the file can still fail.
  const [acceptedOnly, setAcceptedOnly] = useState(false);

  async function sendFile(chosen: File): Promise<boolean> {
    const message = await upload(quotation.id, quotation.deal.id, chosen);
    if (message) {
      setFailure({
        message: `The quotation is accepted, but the file was not saved. ${message}`,
        stale: false,
      });
      return false;
    }
    return true;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFailure(null);
    setNoteError(null);
    if (accept && file && !acceptedOnly) {
      const problem = checkSignedCopy(file);
      if (problem) {
        setFileError(problem);
        return;
      }
    }
    submitting.current = true;
    setPending(true);
    onBusyChange(true);
    try {
      if (!acceptedOnly) {
        await decide({
          id: quotation.id,
          dealId: quotation.deal.id,
          status: mode,
          note: accept ? undefined : note.trim() || undefined,
        }).unwrap();
        setAcceptedOnly(true);
        toast.success(accept ? "Quotation accepted" : "Quotation rejected");
      }
      // The acceptance stands even when the file does not save; the form stays for a retry.
      if (accept && file && !(await sendFile(file))) return;
      onClose();
    } catch (error) {
      if (!isApiError(error)) {
        setFailure({ message: "Could not save. Try again.", stale: false });
        return;
      }
      const message = error.fieldErrors?.note?.[0];
      if (message) {
        setNoteError(message);
        return;
      }
      setFailure({
        message: error.message,
        stale: [404, 409, 412].includes(error.status),
      });
    } finally {
      submitting.current = false;
      setPending(false);
      onBusyChange(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      {accept ? null : (
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-note`}>Note</Label>
          <Textarea
            id={`${uid}-note`}
            rows={3}
            placeholder="What did the client say?"
            value={note}
            maxLength={QUOTATION_DECISION_NOTE_MAX_LENGTH}
            disabled={pending}
            aria-invalid={noteError ? true : undefined}
            aria-describedby={noteError ? `${uid}-note-error` : undefined}
            onChange={(e) => setNote(e.target.value)}
          />
          {noteError ? (
            <p id={`${uid}-note-error`} role="alert" className="text-sm text-destructive">
              {noteError}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Optional.</p>
          )}
        </div>
      )}
      {accept ? (
        <SignedCopyField
          label="Signed copy (optional)"
          hint="If the client signed on paper, add the scan or photo. PDF, JPG or PNG, up to 10 MB."
          error={fileError}
          disabled={pending || acceptedOnly}
          uploadPercent={sending ? percent : null}
          onPick={(picked) => {
            setFile(picked);
            setFileError(picked ? checkSignedCopy(picked) : null);
          }}
        />
      ) : null}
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
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          {acceptedOnly ? "Close" : "Cancel"}
        </Button>
        {acceptedOnly && !file ? null : (
          <Button
            type="submit"
            variant={accept ? "default" : "destructive"}
            disabled={pending}
          >
            {pending
              ? "Saving…"
              : acceptedOnly
                ? "Retry upload"
                : accept
                  ? "Accept"
                  : "Reject"}
          </Button>
        )}
      </DialogFooter>
      <p className="sr-only">{versionLabel(quotation.number, quotation.version)}</p>
    </form>
  );
}

/**
 * Accept or reject a sent quotation. Accept explains what happens (the deal moves to Awaiting
 * Payment, no undo); Reject takes an optional note. Stays mounted and is driven by `open`; the
 * form is keyed by `session`.
 */
export function DecideQuotationDialog({
  open,
  session,
  value,
  onClose,
  onExited,
  onReload,
}: {
  open: boolean;
  session: number;
  /** Keep it set until `onExited`. */
  value: { quotation: QuotationDetail; mode: DecideMode } | null;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const accept = value?.mode === "ACCEPTED";
  const label = value
    ? versionLabel(value.quotation.number, value.quotation.version)
    : "";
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
            {accept ? `Mark ${label} as accepted?` : `Mark ${label} as rejected?`}
          </DialogTitle>
          <DialogDescription>
            {accept
              ? "The deal moves to Awaiting Payment. Other versions can no longer be accepted. This can't be undone."
              : "You can revise the quotation afterwards to send a new version."}
          </DialogDescription>
        </DialogHeader>
        {value ? (
          <DecideForm
            key={session}
            quotation={value.quotation}
            mode={value.mode}
            onClose={onClose}
            onReload={onReload}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
