"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

export type PathStep = {
  key: string;
  label: string;
  /** Passed steps show a check; the current step shows its own icon; steps ahead show none. */
  state: "passed" | "current" | "ahead";
  icon: typeof Tick02Icon;
  disabled: boolean;
  onClick: () => void;
  /** Read by screen readers only. */
  note?: string;
};

// The point of each arrow is --p wide; the next step overlaps by --p minus the gap (3px).
// Class names are written out in full so Tailwind can find them.
const SHAPE = {
  scroll: {
    only: "rounded-lg",
    first:
      "rounded-s-lg [clip-path:polygon(0_0,calc(100%_-_var(--p))_0,100%_50%,calc(100%_-_var(--p))_100%,0_100%)]",
    middle:
      "[clip-path:polygon(0_0,calc(100%_-_var(--p))_0,100%_50%,calc(100%_-_var(--p))_100%,0_100%,var(--p)_50%)]",
    last: "rounded-e-lg [clip-path:polygon(0_0,100%_0,100%_100%,0_100%,var(--p)_50%)]",
  },
  grid: {
    only: "rounded-lg",
    first:
      "rounded-lg sm:rounded-s-lg sm:rounded-e-none sm:[clip-path:polygon(0_0,calc(100%_-_var(--p))_0,100%_50%,calc(100%_-_var(--p))_100%,0_100%)]",
    middle:
      "rounded-lg sm:rounded-none sm:[clip-path:polygon(0_0,calc(100%_-_var(--p))_0,100%_50%,calc(100%_-_var(--p))_100%,0_100%,var(--p)_50%)]",
    last: "rounded-lg sm:rounded-s-none sm:rounded-e-lg sm:[clip-path:polygon(0_0,100%_0,100%_100%,0_100%,var(--p)_50%)]",
  },
} as const;
const SPACING = {
  scroll: {
    only: "px-3",
    first: "ps-4 pe-[calc(var(--p)_+_0.75rem)]",
    middle: "ps-[calc(var(--p)_+_0.75rem)] pe-[calc(var(--p)_+_0.75rem)]",
    last: "ps-[calc(var(--p)_+_0.75rem)] pe-5",
    overlap: "-ms-[calc(var(--p)_-_3px)]",
  },
  grid: {
    only: "px-3",
    first: "px-3 sm:ps-4 sm:pe-[calc(var(--p)_+_0.75rem)]",
    middle:
      "px-3 sm:ps-[calc(var(--p)_+_0.75rem)] sm:pe-[calc(var(--p)_+_0.75rem)]",
    last: "px-3 sm:ps-[calc(var(--p)_+_0.75rem)] sm:pe-5",
    overlap: "sm:-ms-[calc(var(--p)_-_3px)]",
  },
} as const;

/**
 * A row of joined arrow steps (lead status, deal stage). The current step is primary blue with
 * its own icon and bold text, passed steps are grey with dark text and a check, steps ahead are a
 * lighter grey with softer text. Colour is never the only signal: the check, the icon, the weight and `aria-current` say
 * the same. The background is a clipped inner span so the button keeps a visible focus ring;
 * only that span takes the pointer, so the point of an arrow belongs to its own step.
 * Each step is as wide as its text.
 * `grid`: four steps, a 2x2 block of plain rounded steps on phones. `scroll`: any number of
 * steps, scrolling sideways inside the path.
 */
export function StepPath({
  steps,
  ariaLabel,
  layout,
}: {
  steps: PathStep[];
  ariaLabel: string;
  layout: "grid" | "scroll";
}) {
  const list = (
    <ol
      aria-label={ariaLabel}
      className={cn(
        "[--p:0.75rem]",
        layout === "grid"
          ? "grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:gap-0"
          : "flex w-max",
      )}
    >
      {steps.map((step, i) => {
        const position =
          steps.length === 1
            ? "only"
            : i === 0
              ? "first"
              : i === steps.length - 1
                ? "last"
                : "middle";
        const ahead = step.state === "ahead";
        return (
          <li
            key={step.key}
            className={cn(
              "min-w-0",
              layout === "grid" ? "sm:flex-[0_1_auto]" : "max-w-56 shrink-0",
              i > 0 && SPACING[layout].overlap,
            )}
          >
            <button
              type="button"
              aria-current={step.state === "current" ? "step" : undefined}
              disabled={step.disabled}
              onClick={step.onClick}
              title={step.label}
              className={cn(
                "group pointer-events-none relative flex h-11 w-full rounded-lg text-start text-xs outline-none focus-visible:z-10 focus-visible:ring-[3px] focus-visible:ring-ring sm:text-sm enabled:cursor-pointer disabled:cursor-default",
                step.state === "current" &&
                  "font-semibold text-primary-foreground",
                step.state === "passed" && "font-medium text-foreground",
                ahead && "font-medium text-foreground/70",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-auto absolute inset-0 transition-colors",
                  SHAPE[layout][position],
                  step.state === "current" && "bg-primary",
                  step.state === "passed" &&
                    "bg-foreground/15 group-enabled:group-hover:bg-foreground/20",
                  ahead &&
                    "bg-foreground/5 group-enabled:group-hover:bg-foreground/10",
                )}
              />
              <span
                className={cn(
                  "relative flex min-w-0 flex-1 items-center gap-1.5",
                  SPACING[layout][position],
                  ahead && "group-enabled:group-hover:text-foreground",
                )}
              >
                {!ahead && (
                  <HugeiconsIcon
                    icon={step.state === "passed" ? Tick02Icon : step.icon}
                    strokeWidth={2}
                    aria-hidden
                    className="size-4 shrink-0"
                  />
                )}
                <span className="line-clamp-2 min-w-0 leading-tight wrap-anywhere">
                  {step.label}
                </span>
                {step.state === "passed" && (
                  <span className="sr-only">(completed)</span>
                )}
                {step.note && <span className="sr-only">. {step.note}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
  // Sideways scrolling stays inside the path; the padding keeps the focus ring from being clipped.
  return layout === "scroll" ? (
    <div className="-m-1 min-w-0 flex-1 overflow-x-auto p-1">{list}</div>
  ) : (
    list
  );
}
