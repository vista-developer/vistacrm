"use client";

import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { DatePicker } from "@/components/common/DatePicker";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { addDays } from "@/lib/company-time";
import { FOLLOW_UP_TITLE_MAX_LENGTH } from "@/lib/constants";
import {
  FOLLOW_UP_ICON,
  FOLLOW_UP_TYPE_LABEL,
  FOLLOW_UP_TYPES,
  QUICK_DAYS,
  type FollowUpFieldErrors,
  type FollowUpFieldKey,
  type FollowUpFieldValues,
} from "@/lib/follow-ups";

const TYPE_OPTIONS = FOLLOW_UP_TYPES.map((value) => ({
  value,
  label: FOLLOW_UP_TYPE_LABEL[value],
  icon: FOLLOW_UP_ICON[value],
}));

/** The element id of a field, so a caller can focus the first one with an error. */
export function followUpFieldId(uid: string, key: FollowUpFieldKey): string {
  return `${uid}-${key}`;
}

/**
 * The fields shared by the add and edit dialog and the "Change" step of finishing: type, title,
 * date and time. Each field has its own column or row, so an error under one never moves its
 * neighbour. The caller owns the values and the errors and clears an error when its field changes.
 */
export function FollowUpFields({
  uid,
  values,
  errors,
  disabled,
  onChange,
  marksFirstField,
}: {
  uid: string;
  values: FollowUpFieldValues;
  errors: FollowUpFieldErrors;
  disabled?: boolean;
  onChange: (patch: Partial<FollowUpFieldValues>) => void;
  /** Marks the chosen type button as where a dialog puts focus first. */
  marksFirstField?: boolean;
}) {
  const today = useCompanyToday();
  const other = values.type === "OTHER";
  const errorProps = (key: FollowUpFieldKey) =>
    errors[key]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": `${followUpFieldId(uid, key)}-error`,
        }
      : {};
  const errorText = (key: FollowUpFieldKey) =>
    errors[key] ? (
      <p
        id={`${followUpFieldId(uid, key)}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;

  return (
    <>
      <FieldSet className="min-w-0 gap-1.5">
        <FieldLegend variant="label" className="mb-2">
          Type
        </FieldLegend>
        <ChoiceButtons
          label="Type"
          options={TYPE_OPTIONS}
          value={values.type}
          disabled={disabled}
          firstFieldMarker={marksFirstField}
          onChange={(type) => onChange({ type })}
        />
      </FieldSet>
      <div className="grid min-w-0 content-start gap-1.5">
        <Label htmlFor={followUpFieldId(uid, "title")}>
          {other ? "What needs doing?" : "What is it about?"}
          {other ? (
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          ) : (
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          )}
        </Label>
        <Input
          id={followUpFieldId(uid, "title")}
          maxLength={FOLLOW_UP_TITLE_MAX_LENGTH}
          value={values.title}
          disabled={disabled}
          aria-required={other ? "true" : undefined}
          {...errorProps("title")}
          onChange={(event) => onChange({ title: event.target.value })}
        />
        {errorText("title")}
      </div>
      <div className="grid min-w-0 gap-3">
        <ChoiceButtons
          label="Quick dates"
          size="xs"
          options={QUICK_DAYS.map(({ label, days }) => ({
            value: addDays(today, days),
            label,
          }))}
          value={values.date}
          disabled={disabled}
          onChange={(date) => onChange({ date })}
        />
        <div className="grid grid-cols-2 items-start gap-4">
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={followUpFieldId(uid, "date")}>
              Date
              <span aria-hidden="true" className="text-destructive">
                *
              </span>
            </Label>
            <DatePicker
              id={followUpFieldId(uid, "date")}
              label="Date"
              value={values.date}
              min={today}
              required
              disabled={disabled}
              invalid={Boolean(errors.date)}
              describedBy={
                errors.date
                  ? `${followUpFieldId(uid, "date")}-error`
                  : undefined
              }
              onChange={(date) => onChange({ date })}
            />
            {errorText("date")}
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={followUpFieldId(uid, "time")}>
              Time
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <Input
              id={followUpFieldId(uid, "time")}
              type="time"
              value={values.time}
              disabled={disabled}
              {...errorProps("time")}
              onChange={(event) => onChange({ time: event.target.value })}
            />
            {errorText("time")}
          </div>
        </div>
      </div>
    </>
  );
}
