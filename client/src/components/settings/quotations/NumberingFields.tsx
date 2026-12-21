"use client";

import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import {
  QUOTATION_NUMBER_NEXT_MAX,
  QUOTATION_NUMBER_PATTERN_MAX_LENGTH,
} from "@/lib/constants";
import {
  NUMBER_TOKENS,
  checkNumberPattern,
  previewNumber,
} from "@/lib/quotation-numbering";
import type { QuotationResetEvery } from "@/types";

/** The numbering part of a settings form, as text. Quotations and proformas each have their own. */
export type NumberingDraft = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: string;
  resetEvery: QuotationResetEvery;
  nextSequence: string;
};
export type NumberingKey = keyof NumberingDraft;
export type NumberingErrors = Partial<Record<NumberingKey, string>>;

export const NUMBERING_PREFIX_PATTERN = /^[A-Z0-9]{1,10}$/;
const RESET_CHOICES = [
  { value: "YEAR", label: "Every year" },
  { value: "MONTH", label: "Every month" },
  { value: "NEVER", label: "Never" },
] as const;

/** Text checks of the numbering fields. The server has the last word. */
export function checkNumbering(
  draft: NumberingDraft,
  currentNext: number,
): NumberingErrors {
  const errors: NumberingErrors = {};
  if (!NUMBERING_PREFIX_PATTERN.test(draft.prefix)) {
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
  return errors;
}

/**
 * Prefix, number format, minimum digits, restart rule, next number and a preview. While the fields
 * are as saved the server's own "next number" is shown; after an edit a local preview takes its
 * place, labelled as such.
 */
export function NumberingFields({
  uid,
  draft,
  base,
  errors,
  disabled,
  savedNextNumber,
  onChange,
}: {
  uid: string;
  draft: NumberingDraft;
  /** The values as saved. */
  base: NumberingDraft;
  errors: NumberingErrors;
  disabled: boolean;
  /** The server's "next number" for the saved settings. */
  savedNextNumber: string;
  onChange: (patch: Partial<NumberingDraft>) => void;
}) {
  const today = useCompanyToday();
  const set = <K extends NumberingKey>(key: K, value: NumberingDraft[K]) =>
    onChange({ [key]: value } as Partial<NumberingDraft>);
  const errorText = (key: NumberingKey) =>
    errors[key] ? (
      <p
        id={`${uid}-${key}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;
  const invalid = (key: NumberingKey) =>
    errors[key]
      ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${key}-error` }
      : {};

  const changed =
    draft.prefix !== base.prefix ||
    draft.numberPattern.trim() !== base.numberPattern ||
    draft.sequenceDigits.trim() !== base.sequenceDigits ||
    draft.resetEvery !== base.resetEvery ||
    draft.nextSequence.trim() !== base.nextSequence;
  const typedDigits = Number(draft.sequenceDigits);
  const typedNext = Number(draft.nextSequence);
  const previewable =
    NUMBERING_PREFIX_PATTERN.test(draft.prefix) &&
    !checkNumberPattern(draft.numberPattern, draft.resetEvery) &&
    Number.isInteger(typedDigits) &&
    typedDigits >= 1 &&
    typedDigits <= 6 &&
    Number.isInteger(typedNext) &&
    typedNext >= 1;
  const preview = previewable
    ? previewNumber(draft.numberPattern, draft.prefix, typedDigits, typedNext, today)
    : null;

  return (
    <div className="grid max-w-xl gap-4">
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor={`${uid}-prefix`}>Number prefix</Label>
        <Input
          id={`${uid}-prefix`}
          value={draft.prefix}
          maxLength={10}
          disabled={disabled}
          autoCapitalize="characters"
          className="uppercase"
          {...invalid("prefix")}
          onChange={(e) => set("prefix", e.target.value.toUpperCase())}
        />
        {errorText("prefix")}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-numberPattern`}>Number format</Label>
        <Input
          id={`${uid}-numberPattern`}
          value={draft.numberPattern}
          maxLength={QUOTATION_NUMBER_PATTERN_MAX_LENGTH}
          disabled={disabled}
          autoCapitalize="characters"
          spellCheck={false}
          className="max-w-sm uppercase tabular-nums"
          {...invalid("numberPattern")}
          onChange={(e) => set("numberPattern", e.target.value.toUpperCase())}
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
          disabled={disabled}
          className="tabular-nums"
          {...invalid("sequenceDigits")}
          onChange={(e) => set("sequenceDigits", e.target.value)}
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
          disabled={disabled}
          onChange={(next) => set("resetEvery", next)}
        />
        {errorText("resetEvery")}
      </div>
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor={`${uid}-nextSequence`}>Next number</Label>
        <Input
          id={`${uid}-nextSequence`}
          inputMode="numeric"
          value={draft.nextSequence}
          disabled={disabled}
          className="tabular-nums"
          {...invalid("nextSequence")}
          onChange={(e) => set("nextSequence", e.target.value)}
        />
        {errorText("nextSequence")}
        <p className="text-sm text-muted-foreground">
          The counter for the current period. It can only go up.
        </p>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {changed ? "Preview" : "Next number"}:{" "}
        <span className="tabular-nums">
          {changed ? (preview ?? "Fix the fields above to see it") : savedNextNumber}
        </span>
      </p>
    </div>
  );
}
