"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type FilterChip = {
  key: string;
  /** Visible text, for example "Status: Prospect". */
  label: string;
  onRemove: () => void;
};

/** Row of removable chips for the active filters. Renders nothing when there are none. */
export function ActiveFilterChips({
  chips,
  onClearAll,
  className,
}: {
  chips: FilterChip[];
  onClearAll: () => void;
  className?: string;
}) {
  if (chips.length === 0) return null;
  return (
    <div
      role="group"
      aria-label="Active filters"
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      {chips.map((chip) => (
        <Button
          key={chip.key}
          type="button"
          variant="secondary"
          size="sm"
          aria-label={`Remove filter ${chip.label}`}
          onClick={chip.onRemove}
        >
          {chip.label}
          <HugeiconsIcon
            icon={Cancel01Icon}
            strokeWidth={2}
            data-icon="inline-end"
            aria-hidden
          />
        </Button>
      ))}
      <Button type="button" variant="ghost" size="sm" onClick={onClearAll}>
        Clear all
      </Button>
    </div>
  );
}

/** A field with more values than this gets one summary chip instead of one chip per value. */
export const MAX_VALUE_CHIPS = 3;

/**
 * Chips for one multi-value field: one removable chip per value, or one "Assigned to: 5 selected"
 * chip that clears the whole field when there are more than `MAX_VALUE_CHIPS`.
 */
export function listFilterChips({
  key,
  label,
  values,
  nameOf,
  onRemoveValue,
  onClear,
}: {
  key: string;
  /** Field label, for example "Assigned to". */
  label: string;
  values: string[];
  nameOf: (value: string) => string;
  onRemoveValue: (value: string) => void;
  onClear: () => void;
}): FilterChip[] {
  if (values.length === 0) return [];
  if (values.length > MAX_VALUE_CHIPS) {
    return [
      {
        key,
        label: `${label}: ${values.length} selected`,
        onRemove: onClear,
      },
    ];
  }
  return values.map((value) => ({
    key: `${key}:${value}`,
    label: `${label}: ${nameOf(value)}`,
    onRemove: () => onRemoveValue(value),
  }));
}
