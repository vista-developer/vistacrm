"use client";

import { useId, useState, type ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * A chart with its words: a caption, the chart in a parent of fixed height, and a "Show as table"
 * button. The table is the text version of the chart and stays in the page (`sr-only`) while it
 * is hidden, so a screen reader always has it. It is told whether it is visible, so it can leave
 * its links out while it cannot be seen (a hidden link must not take keyboard focus).
 */
export function ChartFrame({
  caption,
  children,
  table,
  tableLabel,
}: {
  caption: ReactNode;
  children: ReactNode;
  /** Omit it when the page already has a text version beside the chart (the funnel's step list). */
  table?: (visible: boolean) => ReactNode;
  /** What the table lists, for the button's name: "Show as table". */
  tableLabel?: string;
}) {
  const [shown, setShown] = useState(false);
  const tableId = useId();
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="text-sm text-muted-foreground">{caption}</figcaption>
      <div className="h-64 md:h-72">{children}</div>
      {table ? (
        <>
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="max-md:h-11"
              aria-expanded={shown}
              aria-controls={tableId}
              onClick={() => setShown((value) => !value)}
            >
              {shown ? "Hide table" : "Show as table"}
              <span className="sr-only"> of {tableLabel}</span>
            </Button>
          </div>
          <div id={tableId} className={cn(!shown && "sr-only")}>
            {table(shown)}
          </div>
        </>
      ) : null}
    </figure>
  );
}

/** A chart that is loading: a block of the chart's height. */
export function ChartLoading({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      <Skeleton className="h-64 w-full rounded-xl md:h-72" />
    </div>
  );
}

/** A chart that failed: said inside its own card, so the rest of the page keeps working. */
export function ChartError({
  onRetry,
  retrying,
}: {
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <Alert variant="destructive">
      <AlertTitle>The chart could not be loaded.</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-3">
        Something went wrong.
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="max-md:h-11"
          disabled={retrying}
          onClick={onRetry}
        >
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** An empty chart: the chart's own height, with one friendly sentence in the middle. */
export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-64 items-center justify-center rounded-xl bg-muted/40 px-6 text-center text-sm text-muted-foreground md:h-72">
      {children}
    </div>
  );
}
