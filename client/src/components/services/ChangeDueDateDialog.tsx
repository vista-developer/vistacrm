"use client";

import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/common/DatePicker";
import {
  DialogFailure,
  FieldMessage,
  ServiceDialogShell,
  useDialogSubmit,
} from "@/components/services/ServiceDialog";
import { workClientName, workTitle } from "@/components/services/service-work-text";
import { shortDay } from "@/lib/engagements";
import { useChangeServiceCycleDueMutation } from "@/store/api/clientServicesApi";
import type { ServiceWorkCard } from "@/types";

const REASON_MAX = 500;

function Form({
  work,
  setBusy,
  onClose,
}: {
  work: ServiceWorkCard;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const [change] = useChangeServiceCycleDueMutation();
  const submit = useDialogSubmit(setBusy);
  const [dueDate, setDueDate] = useState(work.dueDate);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ dueDate?: string; reason?: string }>(
    {},
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submit.pending) return;
    const found: { dueDate?: string; reason?: string } = {};
    if (!dueDate) found.dueDate = "Choose the new due date";
    else if (dueDate < work.periodStart)
      found.dueDate = "The due date must be on or after the period starts";
    else if (dueDate === work.dueDate)
      found.dueDate = "Choose a different date";
    if (!reason.trim()) found.reason = "Say why the date changes";
    setErrors(found);
    if (found.dueDate || found.reason) return;
    const ok = await submit.run(() =>
      change({
        id: work.id,
        version: work.updatedAt,
        body: { dueDate, reason: reason.trim() },
      }).unwrap(),
    );
    if (ok) {
      toast.success(`Due date is now ${shortDay(dueDate)}`);
      onClose();
    }
  }

  const dateMessage = errors.dueDate ?? submit.fieldErrors.dueDate;
  const reasonMessage = errors.reason ?? submit.fieldErrors.reason;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Change due date</DialogTitle>
        <DialogDescription>
          {workTitle(work)} for {workClientName(work)}. Use this when the tax
          authority gives more time.
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" noValidate onSubmit={(e) => void onSubmit(e)}>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-date`}>New due date</FieldLabel>
          <DatePicker
            id={`${uid}-date`}
            value={dueDate}
            label="New due date"
            min={work.periodStart}
            required
            disabled={submit.pending}
            invalid={Boolean(dateMessage)}
            describedBy={dateMessage ? `${uid}-date-error` : undefined}
            onChange={(next) => {
              setDueDate(next);
              setErrors((e) => ({ ...e, dueDate: undefined }));
              submit.clearField("dueDate");
            }}
          />
          <FieldMessage id={`${uid}-date-error`} text={dateMessage} />
        </Field>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-reason`}>Reason</FieldLabel>
          <Textarea
            id={`${uid}-reason`}
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            disabled={submit.pending}
            aria-invalid={reasonMessage ? true : undefined}
            aria-describedby={reasonMessage ? `${uid}-reason-error` : undefined}
            onChange={(e) => {
              setReason(e.target.value);
              setErrors((x) => ({ ...x, reason: undefined }));
              submit.clearField("reason");
            }}
          />
          <FieldMessage id={`${uid}-reason-error`} text={reasonMessage} />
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
            {submit.pending ? "Saving…" : "Change due date"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/** A new due date for one piece of work, with the reason kept in its history. */
export function ChangeDueDateDialog({
  open,
  session,
  work,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  work: ServiceWorkCard | null;
  onClose: () => void;
  onExited: () => void;
}) {
  return (
    <ServiceDialogShell open={open} onClose={onClose} onExited={onExited}>
      {(setBusy) =>
        work ? (
          <Form key={session} work={work} setBusy={setBusy} onClose={onClose} />
        ) : null
      }
    </ServiceDialogShell>
  );
}
