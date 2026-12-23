"use client";

import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { OptionSelect } from "@/components/common/OptionSelect";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  REMINDER_DAYS_LIST_MAX,
  REMINDER_TIMING_LABEL,
  describeDocumentDay,
  describePaymentDay,
  describePaymentDayShort,
  paymentDayChoices,
  type PaymentWhen,
} from "@/lib/reminders";
import { cn } from "@/lib/utils";
import type { ReminderSubject, ReminderTiming } from "@/types";

const MODES = ["DAYS_AT_TIME", "DAILY"] as const;

/**
 * The "when" of a payment reminder: **On specific days** (toggle chips for the days the range
 * allows, 1 to 10) or **Every day** (every working day from a chosen day). Used by the staff
 * reminder dialog and the client reminder dialog. The caller owns `value`, the error text and the
 * server's `range` (days counted from the due date, negative before). `id` goes on the first
 * focusable control so a dialog can focus it when there is an error.
 */
export function ReminderDaysField({
  id,
  value,
  range,
  timings,
  onChange,
  disabled,
  error,
  endsOnDueDay,
  subject,
  dailyAllowed = true,
}: {
  id: string;
  value: PaymentWhen;
  range: { min: number; max: number };
  /** The timings the server offers; with only one, the choice is not shown. */
  timings: readonly ReminderTiming[];
  onChange: (next: PaymentWhen) => void;
  disabled?: boolean;
  /** Shown under the field with `role="alert"`. */
  error?: string;
  /** Payments due (staff): "every day" ends on the due day, not when paid. */
  endsOnDueDay?: boolean;
  /** The kind of reminder, for its day lists and words (service work differs from payments). */
  subject?: ReminderSubject;
  /** False when a chosen recipient cannot get "Every day": the choice is not offered. */
  dailyAllowed?: boolean;
}) {
  const bothTimings = MODES.every((mode) => timings.includes(mode));
  const modes = MODES.filter(
    (mode) => timings.includes(mode) && (dailyAllowed || mode !== "DAILY"),
  );
  const showModes = modes.length > 1;
  const dailyBlocked = bothTimings && !dailyAllowed;
  const daily = value.timing === "DAILY" && dailyAllowed;
  const choices = paymentDayChoices(range, [...value.days, value.start], subject);
  const errorId = `${id}-error`;
  const toDueDay = endsOnDueDay || subject === "SERVICE_DUE";
  const documents = subject === "DOCUMENT_REQUEST";
  const hint = documents
    ? `Every working day until the work moves on, at most ${range.max} days after asking`
    : toDueDay
    ? "Every working day up to the due day"
    : subject === "SERVICE_OVERDUE"
      ? `Every working day until the work is done or skipped, at most ${range.max} days late`
      : `Every working day until it is paid, at most ${range.max} days late`;

  function toggle(day: number) {
    const has = value.days.includes(day);
    if (!has && value.days.length >= REMINDER_DAYS_LIST_MAX) return;
    const days = has
      ? value.days.filter((d) => d !== day)
      : [...value.days, day].sort((a, b) => a - b);
    onChange({ ...value, days });
  }

  return (
    <div className="grid min-w-0 gap-3">
      {showModes ? (
        <ChoiceButtons
          label="When"
          options={modes.map((mode) => ({
            value: mode,
            label: REMINDER_TIMING_LABEL[mode],
          }))}
          value={value.timing}
          disabled={disabled}
          firstFieldMarker
          onChange={(timing) =>
            onChange({
              ...value,
              timing: timing === "DAILY" ? "DAILY" : "DAYS_AT_TIME",
              // Coming back to specific days with none chosen starts from the start day.
              days: value.days.length > 0 ? value.days : [value.start],
            })
          }
        />
      ) : null}
      {dailyBlocked ? (
        <p className="text-sm text-muted-foreground">
          Every day can go to the person doing the work and their manager.
        </p>
      ) : null}

      {daily ? (
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={id}>Starting</Label>
          <OptionSelect
            id={id}
            value={String(value.start)}
            options={choices.map((day) => ({
              value: String(day),
              label: documents
                ? describeDocumentDay(day)
                : describePaymentDay(day),
            }))}
            disabled={disabled}
            invalid={Boolean(error)}
            onChange={(next) => onChange({ ...value, start: Number(next) })}
          />
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
      ) : (
        <div className="grid gap-2">
          <div
            role="group"
            aria-label="Days"
            aria-describedby={error ? errorId : undefined}
            className="flex flex-wrap gap-1.5"
          >
            {choices.map((day, index) => {
              const chosen = value.days.includes(day);
              return (
                <Button
                  key={day}
                  id={index === 0 ? id : undefined}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={chosen}
                  aria-invalid={error ? true : undefined}
                  disabled={
                    disabled ||
                    (!chosen && value.days.length >= REMINDER_DAYS_LIST_MAX)
                  }
                  data-first-field={!showModes && index === 0 ? "" : undefined}
                  className={cn(
                    "max-md:h-11",
                    chosen && "border-foreground/50 bg-muted font-semibold",
                  )}
                  onClick={() => toggle(day)}
                >
                  {documents
                    ? `${day} ${day === 1 ? "day" : "days"}`
                    : describePaymentDayShort(day)}
                </Button>
              );
            })}
          </div>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {value.days.length === 1
              ? "1 day chosen"
              : `${value.days.length} days chosen`}
          </p>
        </div>
      )}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
