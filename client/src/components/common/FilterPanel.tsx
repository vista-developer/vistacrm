"use client";

import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  FilterHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

/**
 * "Filters" toolbar button. Must sit inside the same `Collapsible` as `FilterPanel`, which
 * sets `aria-expanded` and `aria-controls`. Shows the active filter count.
 */
export function FilterPanelTrigger({ activeCount }: { activeCount: number }) {
  return (
    <CollapsibleTrigger
      render={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="group/filters max-md:h-9"
        />
      }
    >
      <HugeiconsIcon
        icon={FilterHorizontalIcon}
        strokeWidth={2}
        data-icon="inline-start"
        aria-hidden
      />
      Filters
      {activeCount > 0 ? (
        <Badge variant="secondary" className="tabular-nums">
          {activeCount}
          <span className="sr-only"> active</span>
        </Badge>
      ) : null}
      <HugeiconsIcon
        icon={ArrowDown01Icon}
        strokeWidth={2}
        data-icon="inline-end"
        aria-hidden
        className="motion-safe:transition-transform group-aria-expanded/filters:rotate-180"
      />
    </CollapsibleTrigger>
  );
}

/**
 * Inline filter panel that expands below the toolbar and pushes the list down. Children are
 * `FilterSelect` or `MultiFilterSelect` fields. Filters apply immediately; the footer shows the live result count.
 */
export function FilterPanel({
  activeCount,
  total,
  isUpdating,
  noun,
  onClearAll,
  children,
}: {
  activeCount: number;
  total: number | undefined;
  isUpdating: boolean;
  noun: { singular: string; plural: string };
  onClearAll: () => void;
  children: ReactNode;
}) {
  const countText =
    total === undefined || isUpdating
      ? "Updating…"
      : `${total} ${total === 1 ? noun.singular : noun.plural}`;
  return (
    <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-200 ease-out data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
      <div className="flex max-h-[40svh] flex-col gap-3 overflow-y-auto border-t border-border/60 bg-muted/40 px-4 py-3 lg:px-6">
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
          {children}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
          <p
            role="status"
            className="text-sm text-muted-foreground tabular-nums"
          >
            {countText}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={activeCount === 0}
            onClick={onClearAll}
          >
            Clear all
          </Button>
        </div>
      </div>
    </CollapsibleContent>
  );
}
