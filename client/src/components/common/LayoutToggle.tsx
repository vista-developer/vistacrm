"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  KanbanIcon,
  LeftToRightListBulletIcon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { StoredLayout } from "@/hooks/useStoredLayout";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "list", label: "List", icon: LeftToRightListBulletIcon },
  { value: "board", label: "Board", icon: KanbanIcon },
] as const;

/**
 * Segmented icon switch between the list and the board: a muted rounded container, the chosen
 * icon on a raised square. Two buttons with `aria-pressed` and a tooltip each. `value` is null
 * until the remembered choice is known.
 */
export function LayoutToggle({
  value,
  onChange,
}: {
  value: StoredLayout | null;
  onChange: (next: StoredLayout) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Layout"
      className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5"
    >
      {OPTIONS.map((option) => {
        const pressed = value === option.value;
        return (
          <Tooltip key={option.value}>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={option.label}
                  aria-pressed={pressed}
                  className={cn(
                    "size-7 max-md:size-10",
                    pressed
                      ? "bg-background text-foreground shadow-xs hover:bg-background"
                      : "text-muted-foreground",
                  )}
                  onClick={() => {
                    if (!pressed) onChange(option.value);
                  }}
                />
              }
            >
              <HugeiconsIcon icon={option.icon} strokeWidth={2} aria-hidden />
            </TooltipTrigger>
            <TooltipContent>{option.label}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
