"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { COLOR_INPUT_FALLBACK } from "@/lib/constants";
import { COLOR_PATTERN } from "@/lib/quotation-templates";

/**
 * A brand colour: the browser's own colour input (it draws its own swatch) beside a hex text
 * input, kept in step. The app never paints the colour itself, and the hex text carries the value
 * for anyone who cannot use the picker.
 */
export function ColorField({
  label,
  value,
  onChange,
  error,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  error?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const valid = COLOR_PATTERN.test(value.trim());
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`${id}-hex`}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          type="color"
          aria-label={`${label} picker`}
          value={valid ? value.trim().toLowerCase() : COLOR_INPUT_FALLBACK}
          disabled={disabled}
          className="h-10 w-14 shrink-0 cursor-pointer p-1"
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
        <Input
          id={`${id}-hex`}
          value={value}
          maxLength={7}
          disabled={disabled}
          autoCapitalize="characters"
          spellCheck={false}
          className="w-28 uppercase tabular-nums"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
