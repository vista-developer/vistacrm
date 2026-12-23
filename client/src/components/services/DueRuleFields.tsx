"use client";

import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { dueRuleText } from "@/lib/service-work";
import type { BillingInterval } from "@/types";

export const DUE_MONTHS_MAX = 12;
export const DUE_DAYS_MAX = 365;

/** A whole number in range, or null when it is not one. Empty counts as 0. */
export function readDueNumber(text: string, max: number): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return 0;
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= 0 && n <= max ? n : null;
}

/**
 * "Due after the period ends": months and days as two number fields with the plain sentence under
 * them. Used for the catalog service and, with an override, for one client's service. The text of
 * a field is kept as typed; `readDueNumber` checks it.
 */
export function DueRuleFields({
  idPrefix,
  months,
  days,
  onMonthsChange,
  onDaysChange,
  frequency,
  label = "Due after the period ends",
  monthsError,
  daysError,
  disabled,
}: {
  idPrefix: string;
  months: string;
  days: string;
  onMonthsChange: (next: string) => void;
  onDaysChange: (next: string) => void;
  frequency?: BillingInterval;
  label?: string;
  monthsError?: string;
  daysError?: string;
  disabled?: boolean;
}) {
  const m = readDueNumber(months, DUE_MONTHS_MAX);
  const d = readDueNumber(days, DUE_DAYS_MAX);
  const sentence =
    m !== null && d !== null
      ? dueRuleText({ monthsAfter: m, daysAfter: d }, frequency)
      : null;
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-3">
        <Field className="gap-1.5" data-invalid={monthsError ? true : undefined}>
          <FieldLabel htmlFor={`${idPrefix}-months`}>Months</FieldLabel>
          <Input
            id={`${idPrefix}-months`}
            type="number"
            inputMode="numeric"
            min={0}
            max={DUE_MONTHS_MAX}
            step={1}
            value={months}
            disabled={disabled}
            aria-invalid={monthsError ? true : undefined}
            aria-describedby={monthsError ? `${idPrefix}-months-error` : undefined}
            onChange={(e) => onMonthsChange(e.target.value)}
          />
          {monthsError ? (
            <p
              id={`${idPrefix}-months-error`}
              role="alert"
              className="text-sm text-destructive"
            >
              {monthsError}
            </p>
          ) : null}
        </Field>
        <Field className="gap-1.5" data-invalid={daysError ? true : undefined}>
          <FieldLabel htmlFor={`${idPrefix}-days`}>Days</FieldLabel>
          <Input
            id={`${idPrefix}-days`}
            type="number"
            inputMode="numeric"
            min={0}
            max={DUE_DAYS_MAX}
            step={1}
            value={days}
            disabled={disabled}
            aria-invalid={daysError ? true : undefined}
            aria-describedby={daysError ? `${idPrefix}-days-error` : undefined}
            onChange={(e) => onDaysChange(e.target.value)}
          />
          {daysError ? (
            <p
              id={`${idPrefix}-days-error`}
              role="alert"
              className="text-sm text-destructive"
            >
              {daysError}
            </p>
          ) : null}
        </Field>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {sentence ?? "Enter whole numbers."}
      </p>
    </fieldset>
  );
}
