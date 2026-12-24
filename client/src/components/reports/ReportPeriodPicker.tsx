"use client";

import { useId, useState } from "react";
import { DatePicker } from "@/components/common/DatePicker";
import { OptionSelect } from "@/components/common/OptionSelect";
import { Label } from "@/components/ui/label";
import {
  REPORT_PRESETS,
  REPORT_PRESET_LABEL,
  presetOf,
  presetRange,
  type ReportPeriod,
  type ReportPreset,
  type ReportPresetChoice,
} from "@/lib/reports";

const OPTIONS = [...REPORT_PRESETS, "CUSTOM" as const].map((value) => ({
  value,
  label: REPORT_PRESET_LABEL[value],
}));

const isChoice = (value: string): value is ReportPresetChoice =>
  OPTIONS.some((o) => o.value === value);

/**
 * The period of a report: a preset (This month by default) or two dates. The picker shows the
 * preset whose days match the dates in the address, else Custom. Choosing Custom shows two date
 * fields (the browser's own on phones). A problem with the dates is said under the picker.
 */
export function ReportPeriodPicker({
  period,
  today,
  error,
  onChange,
}: {
  period: ReportPeriod;
  today: string;
  /** The message for dates that cannot be used; null when they can. */
  error: string | null;
  onChange: (period: ReportPeriod) => void;
}) {
  const id = useId();
  const matched = presetOf(period, today);
  // Custom was chosen but no date has been changed yet, so the dates still match a preset.
  const [forcedCustom, setForcedCustom] = useState(false);
  const choice: ReportPresetChoice = forcedCustom ? "CUSTOM" : matched;
  const custom = choice === "CUSTOM";

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-col gap-1.5 max-md:w-full">
          <Label htmlFor={`${id}-preset`} className="text-xs text-muted-foreground">
            Period
          </Label>
          <OptionSelect
            id={`${id}-preset`}
            className="w-48 max-md:h-11 max-md:w-full"
            value={choice}
            options={OPTIONS}
            onChange={(next) => {
              if (!isChoice(next)) return;
              if (next === "CUSTOM") {
                setForcedCustom(true);
                return;
              }
              setForcedCustom(false);
              onChange(presetRange(next as ReportPreset, today));
            }}
          />
        </div>
        {custom ? (
          <>
            <div className="flex min-w-0 flex-col gap-1.5 max-md:w-full">
              <Label htmlFor={`${id}-from`} className="text-xs text-muted-foreground">
                From
              </Label>
              <DatePicker
                id={`${id}-from`}
                label="From"
                value={period.from}
                max={period.to || undefined}
                required
                invalid={error !== null}
                describedBy={error ? `${id}-error` : undefined}
                className="w-44 max-md:h-11 max-md:w-full"
                onChange={(next) => next && onChange({ from: next, to: period.to })}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5 max-md:w-full">
              <Label htmlFor={`${id}-to`} className="text-xs text-muted-foreground">
                To
              </Label>
              <DatePicker
                id={`${id}-to`}
                label="To"
                value={period.to}
                min={period.from || undefined}
                required
                invalid={error !== null}
                describedBy={error ? `${id}-error` : undefined}
                className="w-44 max-md:h-11 max-md:w-full"
                onChange={(next) => next && onChange({ from: period.from, to: next })}
              />
            </div>
          </>
        ) : null}
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
