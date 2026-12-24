"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Skeleton } from "@/components/ui/skeleton";
import { ChartError } from "@/components/dashboard/ChartFrame";
import { ContentSurface } from "@/components/layout/ContentSurface";

/** A short switch between a few fixed periods; the pressed one is also marked in words. */
export function PeriodSwitch<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <ButtonGroup aria-label={label}>
      {options.map((option) => (
        <Button
          key={option.value}
          type="button"
          size="sm"
          variant={value === option.value ? "secondary" : "outline"}
          aria-pressed={value === option.value}
          className="max-md:h-11"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </ButtonGroup>
  );
}

/**
 * One ranking card: a title, its switches, and a ranked list that scrolls inside the card (at
 * most ten rows), so cards side by side stay the same height. States are said inside the card.
 */
export function RankCard({
  id,
  title,
  controls,
  state,
  empty,
  onRetry,
  retrying,
  children,
}: {
  id: string;
  title: string;
  controls: ReactNode;
  state: "loading" | "error" | "empty" | "ready";
  empty: string;
  onRetry: () => void;
  retrying: boolean;
  children: ReactNode;
}) {
  return (
    <ContentSurface
      aria-labelledby={id}
      className="flex h-full min-w-0 flex-col gap-3 sm:p-5"
    >
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      <div className="flex flex-wrap items-center gap-2">{controls}</div>
      {state === "loading" ? (
        <div
          className="flex flex-col gap-2"
          role="status"
          aria-busy="true"
          aria-label={`Loading ${title.toLowerCase()}`}
        >
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : state === "error" ? (
        <ChartError onRetry={onRetry} retrying={retrying} />
      ) : state === "empty" ? (
        <p className="rounded-xl bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">
          {empty}
        </p>
      ) : (
        <ol className="flex max-h-80 flex-col gap-0.5 overflow-y-auto">
          {children}
        </ol>
      )}
    </ContentSurface>
  );
}
