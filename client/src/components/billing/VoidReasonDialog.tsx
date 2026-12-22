"use client";

import { useId, useRef, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api-error";

const REASON_MIN = 3;
const REASON_MAX = 500;

function Body({
  title,
  description,
  confirm,
  done,
  onConfirm,
  onBusy,
  onClose,
}: {
  title: string;
  description: string;
  confirm: string;
  done: string;
  onConfirm: (reason: string) => Promise<unknown>;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  async function submit() {
    if (submitting.current) return;
    setFailure("");
    const text = reason.trim();
    if (text.length < REASON_MIN) {
      setError("Give a reason of at least 3 characters");
      return;
    }
    setError("");
    submitting.current = true;
    setPending(true);
    onBusy(true);
    try {
      await onConfirm(text);
      toast.success(done);
      onClose();
    } catch (caught) {
      if (isApiError(caught)) {
        const field = caught.fieldErrors?.reason?.[0];
        if (field) setError(field);
        else setFailure(caught.message);
      } else {
        setFailure("Could not remove it. Try again.");
      }
    } finally {
      submitting.current = false;
      setPending(false);
      onBusy(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-reason`}>Reason</Label>
        <Textarea
          id={`${uid}-reason`}
          rows={3}
          value={reason}
          maxLength={REASON_MAX}
          disabled={pending}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${uid}-reason-error` : undefined}
          onChange={(e) => {
            setReason(e.target.value);
            setError("");
          }}
        />
        {error ? (
          <p id={`${uid}-reason-error`} role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={pending}>Keep it</AlertDialogCancel>
        <Button
          type="button"
          variant="destructive"
          disabled={pending}
          onClick={() => void submit()}
        >
          {pending ? "Removing…" : confirm}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/**
 * A confirmation that asks for a reason, for removing a payment or a tax invoice. Stays mounted and
 * is driven by `open`; each opening starts fresh. `onConfirm` makes the request and throws on failure.
 */
export function VoidReasonDialog({
  open,
  session,
  title,
  description,
  confirm = "Remove",
  done,
  onConfirm,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  title: string;
  description: string;
  confirm?: string;
  done: string;
  onConfirm: (reason: string) => Promise<unknown>;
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
        <Body
          key={session}
          title={title}
          description={description}
          confirm={confirm}
          done={done}
          onConfirm={onConfirm}
          onBusy={setBusy}
          onClose={onClose}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}
