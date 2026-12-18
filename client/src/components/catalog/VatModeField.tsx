"use client";

import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VAT_MODES, VAT_MODE_LABEL } from "@/lib/catalog";
import type { VatMode } from "@/types";

const CHOICES = VAT_MODES.map((value) => ({
  value,
  label: VAT_MODE_LABEL[value],
}));

/**
 * "VAT added" or "VAT included". `compact` is a small select for a price row; otherwise two
 * buttons. `label` names the figure it belongs to, for assistive technology.
 */
export function VatModeField({
  id,
  label,
  value,
  onChange,
  disabled,
  compact,
}: {
  id?: string;
  label: string;
  value: VatMode;
  onChange: (next: VatMode) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  if (!compact) {
    return (
      <ChoiceButtons
        label={`VAT for ${label}`}
        options={CHOICES}
        value={value}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }
  return (
    <Select
      value={value}
      items={CHOICES}
      disabled={disabled}
      onValueChange={(next) => {
        if (next === "ADDED" || next === "INCLUDED") onChange(next);
      }}
    >
      <SelectTrigger
        id={id}
        size="sm"
        aria-label={`VAT for ${label}`}
        className="w-full sm:w-36"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {CHOICES.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
