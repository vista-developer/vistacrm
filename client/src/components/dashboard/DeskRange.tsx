"use client";

import { useId, useState } from "react";
import { DatePicker } from "@/components/common/DatePicker";
import { OptionSelect } from "@/components/common/OptionSelect";
import { Label } from "@/components/ui/label";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useStoredChoice } from "@/hooks/useStoredChoice";
import {
  DESK_PRESET_LABEL,
  DESK_PRESETS,
  deskPresetRange,
  deskRangeError,
  type DeskPreset,
  type DeskPresetChoice,
} from "@/lib/desk-range";
import type { DashboardRange } from "@/types";

const OPTIONS = [...DESK_PRESETS, "CUSTOM" as const].map((value) => ({
  value,
  label: DESK_PRESET_LABEL[value],
}));

const isChoice = (value: string): value is DeskPresetChoice =>
  OPTIONS.some((o) => o.value === value);

export type DeskRange = {
  choice: DeskPresetChoice;
  range: DashboardRange;
  /** The message for dates that cannot be used; null when they can. */
  error: string | null;
  today: string;
  setChoice: (next: DeskPresetChoice) => void;
  setCustom: (range: DashboardRange) => void;
};

/**
 * The date range of one desk tab. A preset (Today by default) is remembered on this device under
 * `storageKey`; custom dates are kept only while the page is open. A range that cannot be used is
 * not sent to the server (the last good one stays on screen with the message under the picker).
 */
export function useDeskRange(storageKey: string): DeskRange {
  const today = useCompanyToday();
  const { stored, choose } = useStoredChoice<DeskPreset>(
    storageKey,
    DESK_PRESETS,
  );
  const [custom, setCustomState] = useState<DashboardRange | null>(null);
  const preset: DeskPreset = stored ?? "TODAY";
  const choice: DeskPresetChoice = custom ? "CUSTOM" : preset;
  const range = custom ?? deskPresetRange(preset, today);
  return {
    choice,
    range,
    error: custom ? deskRangeError(custom) : null,
    today,
    setChoice: (next) => {
      if (next === "CUSTOM") {
        setCustomState(deskPresetRange(preset, today));
        return;
      }
      setCustomState(null);
      choose(next);
    },
    setCustom: setCustomState,
  };
}

/** The preset picker, with two date fields when Custom dates is chosen (native on phones). */
export function DeskRangePicker({ desk }: { desk: DeskRange }) {
  const id = useId();
  const { choice, range, error } = desk;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 items-center gap-2 max-md:w-full">
          <Label
            htmlFor={`${id}-preset`}
            className="text-xs text-muted-foreground"
          >
            Dates
          </Label>
          <OptionSelect
            id={`${id}-preset`}
            className="w-40 max-md:h-11 max-md:flex-1"
            value={choice}
            options={OPTIONS}
            onChange={(next) => {
              if (isChoice(next)) desk.setChoice(next);
            }}
          />
        </div>
        {choice === "CUSTOM" ? (
          <>
            <div className="flex min-w-0 items-center gap-2 max-md:w-full">
              <Label
                htmlFor={`${id}-from`}
                className="text-xs text-muted-foreground"
              >
                From
              </Label>
              <DatePicker
                id={`${id}-from`}
                label="From"
                value={range.from}
                max={range.to || undefined}
                required
                invalid={error !== null}
                describedBy={error ? `${id}-error` : undefined}
                className="w-40 max-md:h-11 max-md:flex-1"
                onChange={(next) =>
                  next && desk.setCustom({ from: next, to: range.to })
                }
              />
            </div>
            <div className="flex min-w-0 items-center gap-2 max-md:w-full">
              <Label
                htmlFor={`${id}-to`}
                className="text-xs text-muted-foreground"
              >
                To
              </Label>
              <DatePicker
                id={`${id}-to`}
                label="To"
                value={range.to}
                min={range.from || undefined}
                required
                invalid={error !== null}
                describedBy={error ? `${id}-error` : undefined}
                className="w-40 max-md:h-11 max-md:flex-1"
                onChange={(next) =>
                  next && desk.setCustom({ from: range.from, to: next })
                }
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
