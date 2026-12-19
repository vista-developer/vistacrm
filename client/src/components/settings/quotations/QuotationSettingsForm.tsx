"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { SettingRow } from "@/components/common/SettingRow";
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
  QUOTATION_EMAIL_MESSAGE_MAX_LENGTH,
  QUOTATION_EMAIL_SUBJECT_MAX_LENGTH,
  QUOTATION_TERMS_MAX_LENGTH,
} from "@/lib/constants";
import { useSaveQuotationSettingsMutation } from "@/store/api/quotationsApi";
import type { QuotationSettings } from "@/types";

type Draft = {
  prefix: string;
  validityDays: string;
  terms: string;
  emailSubject: string;
  emailMessage: string;
};
type FieldKey = keyof Draft;
type Errors = Partial<Record<FieldKey, string>>;

const PREFIX_PATTERN = /^[A-Z0-9]{1,10}$/;
const PLACEHOLDERS = "{number}, {company}, {name}, {validUntil} and {sender}";

function toDraft(settings: QuotationSettings): Draft {
  return {
    prefix: settings.prefix,
    validityDays: String(settings.validityDays),
    terms: settings.terms ?? "",
    emailSubject: settings.emailSubject,
    emailMessage: settings.emailMessage,
  };
}

function check(draft: Draft): Errors {
  const errors: Errors = {};
  if (!PREFIX_PATTERN.test(draft.prefix)) {
    errors.prefix = "Use up to 10 letters or digits";
  }
  const days = Number(draft.validityDays);
  if (
    !/^\d{1,3}$/.test(draft.validityDays.trim()) ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 365
  ) {
    errors.validityDays = "Enter a number of days from 1 to 365";
  }
  if (draft.terms.trim().length > QUOTATION_TERMS_MAX_LENGTH) {
    errors.terms = `Use ${QUOTATION_TERMS_MAX_LENGTH} characters or fewer`;
  }
  if (!draft.emailSubject.trim()) errors.emailSubject = "Enter a subject";
  if (!draft.emailMessage.trim()) errors.emailMessage = "Enter a message";
  return errors;
}

/**
 * Settings > Quotations: number prefix, default validity, default terms and the default email
 * text. Save is off until something changed; a save that meets someone else's change (409) asks
 * for a reload first. The parent keys it by the saved time, so a reload starts from what is stored.
 */
export function QuotationSettingsForm({
  settings,
  onReload,
}: {
  settings: QuotationSettings;
  onReload: () => void;
}) {
  const uid = useId();
  const [save, { isLoading }] = useSaveQuotationSettingsMutation();
  const [base] = useState(() => toDraft(settings));
  const [draft, setDraft] = useState<Draft>(base);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<{ message: string; stale: boolean } | null>(
    null,
  );
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const dirty = (Object.keys(base) as FieldKey[]).some(
    (key) => draft[key].trim() !== base[key].trim(),
  );

  function change(key: FieldKey, value: string) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  // The server's preview uses the saved prefix; show the typed one in its place.
  const previewPrefix = PREFIX_PATTERN.test(draft.prefix)
    ? draft.prefix
    : settings.prefix;
  const nextNumber = settings.nextNumber.startsWith(settings.prefix)
    ? `${previewPrefix}${settings.nextNumber.slice(settings.prefix.length)}`
    : settings.nextNumber;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !dirty) return;
    setFailure(null);
    const found = check(draft);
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
        validityDays: Number(draft.validityDays),
        terms: draft.terms.trim() || null,
        emailSubject: draft.emailSubject.trim(),
        emailMessage: draft.emailMessage,
        updatedAt: settings.updatedAt,
      }).unwrap();
      toast.success("Quotation settings saved");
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
      <p id={`${uid}-${key}-error`} role="alert" className="text-sm text-destructive">
        {errors[key]}
      </p>
    ) : null;
  const invalid = (key: FieldKey) =>
    errors[key]
      ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${key}-error` }
      : {};

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex max-w-4xl flex-col gap-4">
      <div className="divide-y">
        <SettingRow
          id={`${uid}-numbering`}
          title="Numbering"
          hint="Quotations are numbered like QT-2026-0001: the prefix, the year and a counter that starts again each January. A prefix change applies to the next number."
        >
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor={`${uid}-prefix`}>Number prefix</Label>
            <Input
              id={`${uid}-prefix`}
              value={draft.prefix}
              maxLength={10}
              disabled={isLoading}
              autoCapitalize="characters"
              className="uppercase"
              {...invalid("prefix")}
              onChange={(e) => change("prefix", e.target.value.toUpperCase())}
            />
            {errorText("prefix")}
            <p className="text-sm text-muted-foreground">
              Next number: <span className="tabular-nums">{nextNumber}</span>
            </p>
          </div>
        </SettingRow>

        <SettingRow
          id={`${uid}-validity`}
          title="Validity"
          hint="How long a new quotation stays valid. The valid-until date is set when the draft is created and can be changed on the draft."
        >
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor={`${uid}-validityDays`}>Valid for</Label>
            <InputGroup>
              <InputGroupInput
                id={`${uid}-validityDays`}
                inputMode="numeric"
                value={draft.validityDays}
                disabled={isLoading}
                className="tabular-nums"
                {...invalid("validityDays")}
                onChange={(e) => change("validityDays", e.target.value)}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>days</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
            {errorText("validityDays")}
          </div>
        </SettingRow>

        <SettingRow
          id={`${uid}-terms-row`}
          title="Default terms"
          hint="Printed at the end of every new quotation. Each draft can change them."
        >
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-terms`}>Default terms</Label>
            <Textarea
              id={`${uid}-terms`}
              rows={6}
              value={draft.terms}
              maxLength={QUOTATION_TERMS_MAX_LENGTH}
              disabled={isLoading}
              className="min-h-32"
              {...invalid("terms")}
              onChange={(e) => change("terms", e.target.value)}
            />
            {errorText("terms")}
          </div>
        </SettingRow>

        <SettingRow
          id={`${uid}-email`}
          title="Email"
          hint="The text a salesperson starts from when sending a quotation. They can edit it before sending."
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
                onChange={(e) => change("emailSubject", e.target.value)}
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
                onChange={(e) => change("emailMessage", e.target.value)}
              />
              {errorText("emailMessage")}
              <p className="text-sm text-muted-foreground">
                You can use {PLACEHOLDERS}. They are filled in when the
                quotation is sent.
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
