"use client";

import { useId, useRef } from "react";
import { InlineMarksToolbar } from "@/components/documents/InlineMarksToolbar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { counterText } from "@/lib/document-blocks";

/**
 * One text of a block with its visible label, the marks toolbar and a counter near the limit.
 * `multiline` gives a growing textarea, else a single-line input. The label can be hidden
 * (screen readers still read it) when a block already shows a heading for it.
 */
export function MarkedTextField({
  label,
  value,
  onChange,
  maxLength,
  multiline,
  rows = 4,
  disabled,
  invalid,
  marks = true,
  labelHidden,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  maxLength: number;
  multiline?: boolean;
  rows?: number;
  disabled?: boolean;
  invalid?: boolean;
  /** Show the marks toolbar. Off for labels that take plain text only. */
  marks?: boolean;
  labelHidden?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const counter = counterText(value.length, maxLength);

  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <Label htmlFor={id} className={labelHidden ? "sr-only" : undefined}>
          {label}
        </Label>
        {marks ? (
          <InlineMarksToolbar
            target={ref}
            value={value}
            onChange={onChange}
            disabled={disabled}
            label={label}
          />
        ) : null}
      </div>
      {multiline ? (
        <Textarea
          id={id}
          ref={(node) => {
            ref.current = node;
          }}
          rows={rows}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={invalid ? true : undefined}
          className="min-h-24"
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input
          id={id}
          ref={(node) => {
            ref.current = node;
          }}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={invalid ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {counter ? (
        <p className="text-xs text-muted-foreground tabular-nums">{counter}</p>
      ) : null}
    </div>
  );
}
