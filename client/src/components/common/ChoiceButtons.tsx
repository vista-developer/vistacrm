"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Icon = Parameters<typeof HugeiconsIcon>[0]["icon"];

export type Choice<T extends string> = {
  value: T;
  label: string;
  icon?: Icon;
};

/**
 * A short row of buttons where exactly one is chosen (`aria-pressed`): a type, a quick date, a
 * view. Plain outline buttons; the chosen one has a heavier border and a muted fill, so it is
 * not told by colour alone. They wrap when there is no room.
 */
export function ChoiceButtons<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  size = "sm",
  className,
  firstFieldMarker,
}: {
  /** The group's accessible name. */
  label: string;
  options: readonly Choice<T>[];
  value: T | null;
  onChange: (next: T) => void;
  disabled?: boolean;
  size?: "xs" | "sm";
  className?: string;
  /** Marks the chosen button as the one a dialog focuses first. */
  firstFieldMarker?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex flex-wrap gap-1.5", className)}
    >
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Button
            key={option.value}
            type="button"
            variant="outline"
            size={size}
            aria-pressed={chosen}
            disabled={disabled}
            data-first-field={
              firstFieldMarker && (chosen || (value === null && option === options[0]))
                ? ""
                : undefined
            }
            className={cn(
              chosen && "border-foreground/50 bg-muted font-semibold",
            )}
            onClick={() => onChange(option.value)}
          >
            {option.icon ? (
              <HugeiconsIcon
                icon={option.icon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden="true"
              />
            ) : null}
            {option.label}
          </Button>
        );
      })}
    </div>
  );
}
