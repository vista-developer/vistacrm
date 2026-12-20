"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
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
  QUOTATION_NUMBER_NEXT_MAX,
  QUOTATION_NUMBER_PATTERN_MAX_LENGTH,
} from "@/lib/constants";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import {
  NUMBER_TOKENS,
  checkNumberPattern,
  previewNumber,
} from "@/lib/quotation-numbering";
import { useSaveQuotationSettingsMutation } from "@/store/api/quotationsApi";
import type { QuotationResetEvery, QuotationSettings } from "@/types";

type Draft = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: string;
  resetEvery: QuotationResetEvery;
  nextSequence: string;
  validityDays: string;
  emailSubject: string;
  emailMessage: string;
};
type FieldKey = keyof Draft;
type Errors = Partial<Record<FieldKey, string>>;

const PREFIX_PATTERN = /^[A-Z0-9]{1,10}$/;
const RESET_CHOICES = [
  { value: "YEAR", label: "Every year" },
  { value: "MONTH", label: "Every month" },
  { value: "NEVER", label: "Never" },
] as const;
const PLACEHOLDERS = "{number}, {company}, {name}, {validUntil} and {sender}";

function toDraft(settings: QuotationSettings): Draft {
  return {
    prefix: settings.prefix,
    numberPattern: settings.numberPattern,
    sequenceDigits: String(settings.sequenceDigits),
    resetEvery: settings.resetEvery,
    nextSequence: String(settings.nextSequence),
    validityDays: String(settings.validityDays),
    emailSubject: settings.emailSubject,
    emailMessage: settings.emailMessage,
  };
}

function check(draft: Draft, currentNext: number): Errors {
  const errors: Errors = {};
  if (!PREFIX_PATTERN.test(draft.prefix)) {
    errors.prefix = "Use up to 10 letters or digits";
  }
  const patternProblem = checkNumberPattern(draft.numberPattern, draft.resetEvery);
  if (patternProblem) errors.numberPattern = patternProblem;
  const digits = Number(draft.sequenceDigits);
  if (!/^\d$/.test(draft.sequenceDigits.trim()) || digits < 1 || digits > 6) {
    errors.sequenceDigits = "Enter a number from 1 to 6";
  }
  const next = Number(draft.nextSequence);
  if (
    !/^\d{1,6}$/.test(draft.nextSequence.trim()) ||
    next < 1 ||
    next > QUOTATION_NUMBER_NEXT_MAX
  ) {
    errors.nextSequence = `Enter a number from 1 to ${QUOTATION_NUMBER_NEXT_MAX.toLocaleString("en-US")}`;
  } else if (next < currentNext) {
    errors.nextSequence = `Numbers up to ${currentNext - 1} are already used. Choose ${currentNext} or more`;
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
  const today = useCompanyToday();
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

  function change<K extends FieldKey>(key: K, value: Draft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  // While the numbering fields are as saved, the server's own "next number" is shown. After an
  // edit a local preview takes its place, labelled as such; the server makes the real one.
  const numberingChanged =
    draft.prefix !== base.prefix ||
    draft.numberPattern.trim() !== base.numberPattern ||
    draft.sequenceDigits.trim() !== base.sequenceDigits ||
    draft.resetEvery !== base.resetEvery ||
    draft.nextSequence.trim() !== base.nextSequence;
  const typedDigits = Number(draft.sequenceDigits);
  const typedNext = Number(draft.nextSequence);
  const previewable =
    PREFIX_PATTERN.test(draft.prefix) &&
    !checkNumberPattern(draft.numberPattern, draft.resetEvery) &&
    Number.isInteger(typedDigits) &&
    typedDigits >= 1 &&
    typedDigits <= 6 &&
    Number.isInteger(typedNext) &&
    typedNext >= 1;
  const preview = previewable
    ? previewNumber(draft.numberPattern, draft.prefix, typedDigits, typedNext, today)
    : null;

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
        validityDays: Number(draft.validityDays),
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
          hint="How quotation numbers are made. A template can use its own prefix. A change applies to the next number; numbers already made never change."
        >
          <div className="grid max-w-xl gap-4">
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
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-numberPattern`}>Number format</Label>
              <Input
                id={`${uid}-numberPattern`}
                value={draft.numberPattern}
                maxLength={QUOTATION_NUMBER_PATTERN_MAX_LENGTH}
                disabled={isLoading}
                autoCapitalize="characters"
                spellCheck={false}
                className="max-w-sm uppercase tabular-nums"
                {...invalid("numberPattern")}
                onChange={(e) => change("numberPattern", e.target.value.toUpperCase())}
              />
              {errorText("numberPattern")}
              <p className="text-sm text-muted-foreground">
                Tokens: {NUMBER_TOKENS.join(", ")}. Between them use letters, digits,
                / - and .
              </p>
            </div>
            <div className="grid max-w-xs gap-1.5">
              <Label htmlFor={`${uid}-sequenceDigits`}>Minimum digits</Label>
              <Input
                id={`${uid}-sequenceDigits`}
                inputMode="numeric"
                value={draft.sequenceDigits}
                maxLength={1}
                disabled={isLoading}
                className="tabular-nums"
                {...invalid("sequenceDigits")}
                onChange={(e) => change("sequenceDigits", e.target.value)}
              />
              {errorText("sequenceDigits")}
              <p className="text-sm text-muted-foreground">
                The counter is padded with zeros to this many digits.
              </p>
            </div>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">Restart numbering</span>
              <ChoiceButtons<QuotationResetEvery>
                label="Restart numbering"
                options={RESET_CHOICES}
                value={draft.resetEvery}
                disabled={isLoading}
                onChange={(next) => change("resetEvery", next)}
              />
              {errorText("resetEvery")}
            </div>
            <div className="grid max-w-xs gap-1.5">
              <Label htmlFor={`${uid}-nextSequence`}>Next number</Label>
              <Input
                id={`${uid}-nextSequence`}
                inputMode="numeric"
                value={draft.nextSequence}
                disabled={isLoading}
                className="tabular-nums"
                {...invalid("nextSequence")}
                onChange={(e) => change("nextSequence", e.target.value)}
              />
              {errorText("nextSequence")}
              <p className="text-sm text-muted-foreground">
                The counter for the current period. It can only go up.
              </p>
            </div>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {numberingChanged ? "Preview" : "Next number"}:{" "}
              <span className="tabular-nums">
                {numberingChanged
                  ? (preview ?? "Fix the fields above to see it")
                  : settings.nextNumber}
              </span>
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
          title="Terms"
          hint="Terms now live in each quotation template."
        >
          <p className="text-sm">
            Edit the standard terms, and the rest of the text, in{" "}
            <Link
              href="/settings/quotation-templates"
              className="font-medium underline underline-offset-4"
            >
              Settings &gt; Quotation templates
            </Link>
            . Each draft can change them for itself.
          </p>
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
