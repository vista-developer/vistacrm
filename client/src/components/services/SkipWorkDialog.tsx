"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import {
  DialogFailure,
  FieldMessage,
  ServiceDialogShell,
  useDialogSubmit,
} from "@/components/services/ServiceDialog";
import { workClientName, workTitle } from "@/components/services/service-work-text";
import {
  useMoveServiceWork,
  type ServiceMoveResult,
} from "@/hooks/useMoveServiceWork";
import type { ServiceWorkCard } from "@/types";

const REASON_MAX = 500;

function Form({
  work,
  setBusy,
  onClose,
  onSaved,
}: {
  work: ServiceWorkCard;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
  onSaved?: (result: Extract<ServiceMoveResult, { ok: true }>) => void;
}) {
  const uid = useId();
  const move = useMoveServiceWork();
  const submit = useDialogSubmit(setBusy);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submit.pending) return;
    const text = reason.trim();
    if (!text) {
      setError("Say why this is not needed");
      return;
    }
    setError("");
    const ok = await submit.run(async () => {
      const result = await move(
        work,
        { status: "SKIPPED", skipReason: text },
        { quiet: true },
      );
      if (!result.ok) throw result.error;
      onSaved?.(result);
    });
    if (ok) onClose();
  }

  const message = error || submit.fieldErrors.skipReason;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Skip this work</DialogTitle>
        <DialogDescription>
          {workTitle(work)} for {workClientName(work)}. Skipped work is not
          needed this time. You can reopen it later.
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" noValidate onSubmit={(e) => void onSubmit(e)}>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-reason`}>Reason</FieldLabel>
          <Textarea
            id={`${uid}-reason`}
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            disabled={submit.pending}
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? `${uid}-reason-error` : undefined}
            onChange={(e) => {
              setReason(e.target.value);
              setError("");
              submit.clearField("skipReason");
            }}
          />
          <FieldMessage id={`${uid}-reason-error`} text={message} />
        </Field>
        <DialogFailure failure={submit.failure} onReload={onClose} />
        <DialogFooter className="max-md:[&_button]:h-11">
          <Button
            type="button"
            variant="outline"
            disabled={submit.pending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={submit.pending}>
            {submit.pending ? "Saving…" : "Skip"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/** Skip asks for a reason (required) and saves it with the move. */
export function SkipWorkDialog({
  open,
  session,
  work,
  onClose,
  onSaved,
  onExited,
}: {
  open: boolean;
  session: number;
  work: ServiceWorkCard | null;
  onClose: () => void;
  onSaved?: (result: Extract<ServiceMoveResult, { ok: true }>) => void;
  onExited: () => void;
}) {
  return (
    <ServiceDialogShell open={open} onClose={onClose} onExited={onExited}>
      {(setBusy) =>
        work ? (
          <Form
            key={session}
            work={work}
            setBusy={setBusy}
            onClose={onClose}
            onSaved={onSaved}
          />
        ) : null
      }
    </ServiceDialogShell>
  );
}
