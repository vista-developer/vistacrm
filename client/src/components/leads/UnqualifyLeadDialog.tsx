"use client";

import { useId, useRef, useState, type FormEvent } from "react";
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  useChangeLeadStatus,
  type StatusSubject,
} from "@/hooks/useChangeLeadStatus";
import { isApiError } from "@/lib/api-error";
import { LEAD_UNQUALIFIED_NOTE_MAX_LENGTH } from "@/lib/constants";
import {
  LEAD_CLOSED_REASONS,
  LEAD_UNQUALIFIED_REASON_LABEL,
  type LeadClosedStatus,
} from "@/lib/leads";
import type { LeadDetail, LeadUnqualifiedReason } from "@/types";

function UnqualifyForm({
  lead,
  to,
  initialReason,
  onClose,
  onSaved,
  onBusyChange,
}: {
  lead: StatusSubject;
  to: LeadClosedStatus;
  initialReason?: LeadUnqualifiedReason;
  onClose: () => void;
  onSaved?: (lead: LeadDetail, savedAt: number) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const id = useId();
  const change = useChangeLeadStatus();
  // Already there: start from what is stored. Coming from the other status: start empty.
  const editing = lead.status === to;
  const stored = editing ? (lead.unqualifiedReason ?? null) : null;
  const [reason, setReason] = useState<LeadUnqualifiedReason | null>(
    stored ?? initialReason ?? null,
  );
  const [note, setNote] = useState(
    editing ? (lead.unqualifiedNote ?? "") : "",
  );
  // An older reason that is no longer offered stays selectable on its own lead.
  const offered = LEAD_CLOSED_REASONS[to];
  const items = (
    stored && !offered.includes(stored) ? [...offered, stored] : offered
  ).map((value) => ({ value, label: LEAD_UNQUALIFIED_REASON_LABEL[value] }));
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setReasonError(null);
    setNoteError(null);
    setFormError(null);
    if (!reason) {
      setReasonError("Choose a reason");
      return;
    }
    if (reason === "OTHER" && note.trim() === "") {
      setNoteError("Add a short note");
      return;
    }
    submitting.current = true;
    setPending(true);
    onBusyChange(true);
    const result = await change(
      lead,
      { status: to, reason, note: note.trim() || null },
      { quiet: true },
    );
    submitting.current = false;
    setPending(false);
    onBusyChange(false);
    if (result.ok) {
      onSaved?.(result.lead, result.savedAt);
      onClose();
      return;
    }
    if (isApiError(result.error)) {
      const fields = result.error.fieldErrors ?? {};
      if (fields.unqualifiedReason)
        setReasonError(fields.unqualifiedReason.join(". "));
      if (fields.unqualifiedNote)
        setNoteError(fields.unqualifiedNote.join(". "));
      if (!fields.unqualifiedReason && !fields.unqualifiedNote)
        setFormError(result.error.message);
    } else {
      setFormError("Something went wrong. Try again.");
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      aria-busy={pending}
      className="grid gap-4"
    >
      <div aria-live="polite">
        {formError ? (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <Field data-invalid={reasonError ? true : undefined}>
        <FieldLabel htmlFor={`${id}-reason`}>Reason</FieldLabel>
        <Select
          value={reason}
          items={items}
          disabled={pending}
          onValueChange={(next) => {
            if (typeof next === "string") {
              setReason(next as LeadUnqualifiedReason);
              setReasonError(null);
            }
          }}
        >
          <SelectTrigger
            id={`${id}-reason`}
            className="w-full"
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonError ? `${id}-reason-error` : undefined}
          >
            <SelectValue placeholder="Choose a reason" />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {reasonError ? (
          <FieldError id={`${id}-reason-error`} role="alert">
            {reasonError}
          </FieldError>
        ) : null}
      </Field>
      <Field data-invalid={noteError ? true : undefined}>
        <FieldLabel htmlFor={`${id}-note`}>
          Note
          {reason === "OTHER" ? (
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          ) : (
            <span className="font-normal text-muted-foreground">
              {" "}
              (optional)
            </span>
          )}
        </FieldLabel>
        <Textarea
          id={`${id}-note`}
          rows={3}
          maxLength={LEAD_UNQUALIFIED_NOTE_MAX_LENGTH}
          value={note}
          disabled={pending}
          aria-required={reason === "OTHER" ? "true" : undefined}
          aria-invalid={noteError ? true : undefined}
          aria-describedby={noteError ? `${id}-note-error` : undefined}
          onChange={(e) => {
            setNote(e.target.value);
            setNoteError(null);
          }}
        />
        {noteError ? (
          <FieldError id={`${id}-note-error`} role="alert">
            {noteError}
          </FieldError>
        ) : null}
      </Field>
      <DialogFooter>
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending
            ? "Saving…"
            : editing
              ? "Save reason"
              : to === "JUNK"
                ? "Mark as junk"
                : "Mark unqualified"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Asks why a lead is not a fit, or what kind of junk it is (`to`). Stays mounted and is driven by `open`; keep `lead` set until
 * `onExited`. The form is keyed by `session`, so each opening starts fresh.
 */
export function UnqualifyLeadDialog({
  open,
  session,
  lead,
  to,
  initialReason,
  onClose,
  onSaved,
  onExited,
}: {
  open: boolean;
  session: number;
  lead: StatusSubject | null;
  to: LeadClosedStatus;
  /** Chosen when the dialog opens on a lead that has no reason yet. */
  initialReason?: LeadUnqualifiedReason;
  onClose: () => void;
  /** Called once the change is saved, just before `onClose`. */
  onSaved?: (lead: LeadDetail, savedAt: number) => void;
  onExited: () => void;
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {lead?.status === to
              ? "Change the reason"
              : `Mark ${lead?.name ?? "lead"} ${to === "JUNK" ? "as junk" : "unqualified"}`}
          </DialogTitle>
          <DialogDescription>
            {to === "JUNK"
              ? "Junk is for leads that were never real customers."
              : "Choose why this lead is not a fit."}{" "}
            You can reopen it later by choosing another status.
          </DialogDescription>
        </DialogHeader>
        {lead ? (
          <UnqualifyForm
            key={session}
            lead={lead}
            to={to}
            initialReason={initialReason}
            onClose={onClose}
            onSaved={onSaved}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
