"use client";

import { useState, type ReactNode } from "react";
import {
  ActiveFilterChips,
  type FilterChip,
} from "@/components/common/ActiveFilterChips";
import { FilterPanelTrigger } from "@/components/common/FilterPanel";
import { ReportPeriodPicker } from "@/components/reports/ReportPeriodPicker";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { REACH_LABEL } from "@/lib/dashboard";
import { periodText, type ReportPeriod } from "@/lib/reports";
import type { DashboardReach } from "@/types";

/**
 * The toolbar every report tab starts with (not a card): the period picker, a Filters button that
 * opens the same kind of filter panel the lists use, the chosen filters as chips, and the period
 * in words with how far the figures reach. `fields` are the filter fields (`MultiFilterSelect`,
 * `OwnerFilterSelect`); without any, there is no Filters button.
 */
export function ReportToolbar({
  period,
  today,
  periodError,
  onPeriodChange,
  fields,
  activeCount,
  chips,
  onClearAll,
  reach,
}: {
  period: ReportPeriod;
  today: string;
  periodError: string | null;
  onPeriodChange: (period: ReportPeriod) => void;
  fields: ReactNode | null;
  activeCount: number;
  chips: FilterChip[];
  onClearAll: () => void;
  reach: DashboardReach | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3 max-md:w-full">
            <ReportPeriodPicker
              period={period}
              today={today}
              error={periodError}
              onChange={onPeriodChange}
            />
            {fields ? (
              <div className="max-md:w-full [&>button]:max-md:w-full">
                <FilterPanelTrigger activeCount={activeCount} />
              </div>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">
            {periodText(period)}
            {reach ? ` · ${REACH_LABEL[reach]}` : ""}
          </p>
        </div>
        {fields ? (
          <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-200 ease-out data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
            <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/5">
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
                {fields}
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="max-md:h-11"
                  disabled={activeCount === 0}
                  onClick={onClearAll}
                >
                  Clear all
                </Button>
              </div>
            </div>
          </CollapsibleContent>
        ) : null}
      </Collapsible>
      {open ? null : <ActiveFilterChips chips={chips} onClearAll={onClearAll} />}
    </div>
  );
}
