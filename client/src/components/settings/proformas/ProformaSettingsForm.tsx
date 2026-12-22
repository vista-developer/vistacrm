"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { SettingRow } from "@/components/common/SettingRow";
import {
  NumberingFields,
  checkNumbering,
  type NumberingDraft,
} from "@/components/settings/quotations/NumberingFields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api-error";
import {
  PROFORMA_DUE_DAYS_MAX,
  QUOTATION_EMAIL_MESSAGE_MAX_LENGTH,
  QUOTATION_EMAIL_SUBJECT_MAX_LENGTH,
} from "@/lib/constants";
import { useSaveProformaSettingsMutation } from "@/store/api/proformasApi";
import type { ProformaSettings } from "@/types";

type Draft = NumberingDraft & {
  dueDays: string;
  emailSubject: string;
  emailMessage: string;
};
type FieldKey = keyof Draft;
type Errors = Partial<Record<FieldKey, string>>;

const PLACEHOLDERS =
  "{number}, {company}, {name}, {period}, {dueDate} and {sender}";

function toDraft(settings: ProformaSettings): Draft {
  return {
    prefix: settings.prefix,
    numberPattern: settings.numberPattern,
    sequenceDigits: String(settings.sequenceDigits),
    resetEvery: settings.resetEvery,
    nextSequence: String(settings.nextSequence),
    dueDays: String(settings.dueDays),
    emailSubject: settings.emailSubject,
    emailMessage: settings.emailMessage,
  };
}

function check(draft: Draft, currentNext: number): Errors {
  const errors: Errors = checkNumbering(draft, currentNext);
  const days = Number(draft.dueDays);
  if (
    !/^\d{1,3}$/.test(draft.dueDays.trim()) ||
    !Number.isInteger(days) ||
    days > PROFORMA_DUE_DAYS_MAX
  ) {
    errors.dueDays = `Enter a number of days from 0 to ${PROFORMA_DUE_DAYS_MAX}`;
  }
  if (!draft.emailSubject.trim()) errors.emailSubject = "Enter a subject";
  if (!draft.emailMessage.trim()) errors.emailMessage = "Enter a message";
  return errors;
}

/**
 * Settings > Proformas: numbering, days to pay and the default email text. Save is off until
 * something changed; a save that meets someone else's change (409) asks for a reload first. The
 * parent keys it by the saved time, so a reload starts from what is stored.
 */
export function ProformaSettingsForm({
  settings,
  onReload,
}: {
  settings: ProformaSettings;
  onReload: () => void;
}) {
  const uid = useId();
  const [save, { isLoading }] = useSaveProformaSettingsMutation();
  const [base] = useState(() => toDraft(settings));
  const [draft, setDraft] = useState<Draft>(base);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<{
    message: string;
    stale: boolean;
  } | null>(null);
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const dirty = (Object.keys(base) as FieldKey[]).some(
    (key) => draft[key].trim() !== base[key].trim(),
  );

  function change(patch: Partial<Draft>) {
    setDraft((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch) as FieldKey[]) delete next[key];
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !dirty) return;
    setFailure(null);
    const found = check(draft, settings.nextSequence);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() =>
        formRef.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    submitting.current = true;
    try {
      await save({
        prefix: draft.prefix,
        numberPattern: draft.numberPattern.trim(),
        sequenceDigits: Number(draft.sequenceDigits),
        resetEvery: draft.resetEvery,
        // Only a raise is sent, so a number taken in the meantime is not set back.
        ...(Number(draft.nextSequence) > settings.nextSequence
          ? { nextSequence: Number(draft.nextSequence) }
          : {}),
        dueDays: Number(draft.dueDays),
        emailSubject: draft.emailSubject.trim(),
        emailMessage: draft.emailMessage,
        updatedAt: settings.updatedAt,
      }).unwrap();
      toast.success("Proforma settings saved");
    } catch (error) {
      if (!isApiError(error)) {
        setFailure({ message: "Could not save. Try again.", stale: false });
        return;
      }
      const placed: Errors = {};
      for (const [name, messages] of Object.entries(error.fieldErrors ?? {})) {
        if (name in draft && messages[0]) placed[name as FieldKey] = messages[0];
      }
      setErrors(placed);
      setFailure(
        Object.keys(placed).length > 0
          ? null
          : { message: error.message, stale: error.status === 409 },
      );
    } finally {
      submitting.current = false;
    }
  }

  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p
        id={`${uid}-${key}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;
  const invalid = (key: FieldKey) =>
    errors[key]
      ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${key}-error` }
      : {};

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      className="flex max-w-4xl flex-col gap-4"
    >
      <div className="divide-y">
        <SettingRow
          id={`${uid}-numbering`}
          title="Numbering"
          hint="How proforma numbers are made. Proformas have their own numbers, apart from quotations. A change applies to the next number; numbers already made never change."
        >
          <NumberingFields
            uid={uid}
            draft={draft}
            base={base}
            errors={errors}
            disabled={isLoading}
            savedNextNumber={settings.nextNumber}
            onChange={change}
          />
        </SettingRow>

        <SettingRow
          id={`${uid}-due`}
          title="Time to pay"
          hint="The due date of a new proforma is this many days after the day it is created. It can be changed on the draft."
        >
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor={`${uid}-dueDays`}>Due after</Label>
            <InputGroup>
              <InputGroupInput
                id={`${uid}-dueDays`}
                inputMode="numeric"
                value={draft.dueDays}
                disabled={isLoading}
                className="tabular-nums"
                {...invalid("dueDays")}
                onChange={(e) => change({ dueDays: e.target.value })}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>days</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
            {errorText("dueDays")}
          </div>
        </SettingRow>

        <SettingRow
          id={`${uid}-email`}
          title="Email"
          hint="The text a salesperson starts from when sending a proforma. They can edit it before sending."
        >
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-emailSubject`}>Email subject</Label>
              <Input
                id={`${uid}-emailSubject`}
                value={draft.emailSubject}
                maxLength={QUOTATION_EMAIL_SUBJECT_MAX_LENGTH}
                disabled={isLoading}
                {...invalid("emailSubject")}
                onChange={(e) => change({ emailSubject: e.target.value })}
              />
              {errorText("emailSubject")}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-emailMessage`}>Email message</Label>
              <Textarea
                id={`${uid}-emailMessage`}
                rows={8}
                value={draft.emailMessage}
                maxLength={QUOTATION_EMAIL_MESSAGE_MAX_LENGTH}
                disabled={isLoading}
                className="min-h-40"
                {...invalid("emailMessage")}
                onChange={(e) => change({ emailMessage: e.target.value })}
              />
              {errorText("emailMessage")}
              <p className="text-sm text-muted-foreground">
                You can use {PLACEHOLDERS}. They are filled in when the proforma
                is sent. Also used when a proforma is sent automatically after a
                client accepts online.
              </p>
            </div>
          </div>
        </SettingRow>
      </div>

      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {failure.message}
              {failure.stale ? (
                <Button type="button" size="sm" variant="secondary" onClick={onReload}>
                  Reload
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={isLoading || !dirty}
          onClick={() => {
            setDraft(base);
            setErrors({});
            setFailure(null);
          }}
        >
          Discard
        </Button>
        <Button type="submit" disabled={isLoading || !dirty}>
          {isLoading ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
