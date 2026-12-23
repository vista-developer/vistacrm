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
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/common/DatePicker";
import {
  DialogFailure,
  FieldMessage,
  ServiceDialogShell,
  useDialogSubmit,
} from "@/components/services/ServiceDialog";
import { workClientName, workTitle } from "@/components/services/service-work-text";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import {
  useMoveServiceWork,
  type ServiceMoveResult,
} from "@/hooks/useMoveServiceWork";
import type { ServiceWorkCard } from "@/types";

const REFERENCE_MAX = 100;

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
  const today = useCompanyToday();
  const move = useMoveServiceWork();
  const submit = useDialogSubmit(setBusy);
  const [doneOn, setDoneOn] = useState(today);
  const [reference, setReference] = useState("");
  const [dateError, setDateError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submit.pending) return;
    if (!doneOn) {
      setDateError("Choose the day it was done");
      return;
    }
    if (doneOn > today) {
      setDateError("Enter a date up to today");
      return;
    }
    setDateError("");
    const ok = await submit.run(async () => {
      const result = await move(
        work,
        {
          status: "DONE",
          completedOn: doneOn,
          referenceNumber: reference.trim() || undefined,
        },
        { quiet: true },
      );
      if (!result.ok) throw result.error;
      onSaved?.(result);
    });
    if (ok) onClose();
  }

  const dateMessage = dateError || submit.fieldErrors.completedOn;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Mark as done</DialogTitle>
        <DialogDescription>
          {workTitle(work)} for {workClientName(work)}
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" noValidate onSubmit={(e) => void onSubmit(e)}>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-date`}>Done on</FieldLabel>
          <DatePicker
            id={`${uid}-date`}
            value={doneOn}
            label="Done on"
            max={today}
            required
            disabled={submit.pending}
            invalid={Boolean(dateMessage)}
            describedBy={dateMessage ? `${uid}-date-error` : undefined}
            onChange={(next) => {
              setDoneOn(next);
              setDateError("");
            }}
          />
          <FieldMessage id={`${uid}-date-error`} text={dateMessage} />
        </Field>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-reference`}>
            Reference number (optional)
          </FieldLabel>
          <Input
            id={`${uid}-reference`}
            autoComplete="off"
            maxLength={REFERENCE_MAX}
            value={reference}
            disabled={submit.pending}
            aria-invalid={submit.fieldErrors.referenceNumber ? true : undefined}
            aria-describedby={
              submit.fieldErrors.referenceNumber
                ? `${uid}-reference-error`
                : `${uid}-reference-hint`
            }
            onChange={(e) => {
              setReference(e.target.value);
              submit.clearField("referenceNumber");
            }}
          />
          <p id={`${uid}-reference-hint`} className="text-xs text-muted-foreground">
            For example the filing acknowledgement number.
          </p>
          <FieldMessage
            id={`${uid}-reference-error`}
            text={submit.fieldErrors.referenceNumber}
          />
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
            {submit.pending ? "Saving…" : "Mark as done"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/**
 * Done asks for the day (default today, never later) and an optional reference number. Closing it
 * without saving does nothing to the work; the board puts a dragged card back through `onClose`.
 */
export function FinishWorkDialog({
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
  /** The save worked; called before `onClose`. */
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
