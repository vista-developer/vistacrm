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
  useMoveDealStage,
  type DealSubject,
} from "@/hooks/useMoveDealStage";
import { isApiError } from "@/lib/api-error";
import { DEAL_LOST_NOTE_MAX_LENGTH } from "@/lib/constants";
import { DEAL_LOST_REASONS, DEAL_LOST_REASON_LABEL } from "@/lib/deals";
import type { DealDetail, DealLostReason, StageRef } from "@/types";

const REASON_ITEMS = DEAL_LOST_REASONS.map((value) => ({
  value,
  label: DEAL_LOST_REASON_LABEL[value],
}));

function LoseForm({
  deal,
  lostStage,
  onClose,
  onSaved,
  onBusyChange,
}: {
  deal: DealSubject;
  lostStage: StageRef;
  onClose: () => void;
  onSaved?: (deal: DealDetail, savedAt: number) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const id = useId();
  const move = useMoveDealStage();
  const [reason, setReason] = useState<DealLostReason | null>(
    deal.lostReason ?? null,
  );
  const [note, setNote] = useState(deal.lostNote ?? "");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const editing = deal.stage.type === "LOST";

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
    const result = await move(
      deal,
      { stageId: lostStage.id, reason, note: note.trim() || null },
      lostStage,
      { quiet: true },
    );
    submitting.current = false;
    setPending(false);
    onBusyChange(false);
    if (result.ok) {
      onSaved?.(result.deal, result.savedAt);
      onClose();
      return;
    }
    if (isApiError(result.error)) {
      const fields = result.error.fieldErrors ?? {};
      if (fields.lostReason) setReasonError(fields.lostReason.join(". "));
      if (fields.lostNote) setNoteError(fields.lostNote.join(". "));
      if (!fields.lostReason && !fields.lostNote)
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
        <FieldLabel htmlFor={`${id}-reason`}>
          Reason
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        </FieldLabel>
        <Select
          value={reason}
          items={REASON_ITEMS}
          disabled={pending}
          onValueChange={(next) => {
            if (typeof next === "string") {
              setReason(next as DealLostReason);
              setReasonError(null);
            }
          }}
        >
          <SelectTrigger
            id={`${id}-reason`}
            className="w-full"
            aria-required="true"
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonError ? `${id}-reason-error` : undefined}
          >
            <SelectValue placeholder="Choose a reason" />
          </SelectTrigger>
          <SelectContent>
            {REASON_ITEMS.map((item) => (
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
          maxLength={DEAL_LOST_NOTE_MAX_LENGTH}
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
          {pending ? "Saving…" : editing ? "Save reason" : "Mark as lost"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Asks why a deal was lost. Also used to change the reason of a lost deal. Stays mounted and is
 * driven by `open`; keep `deal` set until `onExited`. The form is keyed by `session`, so each
 * opening starts fresh.
 */
export function LoseDealDialog({
  open,
  session,
  deal,
  lostStage,
  onClose,
  onSaved,
  onExited,
}: {
  open: boolean;
  session: number;
  deal: DealSubject | null;
  lostStage: StageRef | null;
  onClose: () => void;
  /** Called once the change is saved, just before `onClose`. */
  onSaved?: (deal: DealDetail, savedAt: number) => void;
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
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">
            {deal?.stage.type === "LOST"
              ? "Change the reason"
              : `Mark ${deal?.title ?? "deal"} as lost`}
          </DialogTitle>
          <DialogDescription>
            You can reopen it later by choosing another stage.
          </DialogDescription>
        </DialogHeader>
        {deal && lostStage ? (
          <LoseForm
            key={session}
            deal={deal}
            lostStage={lostStage}
            onClose={onClose}
            onSaved={onSaved}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
