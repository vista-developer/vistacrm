"use client";

import { useState } from "react";
import { formatDistanceStrict, formatDistanceToNowStrict } from "date-fns";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { STAGE_DOT } from "@/components/pipelines/StageBadge";
import { cn } from "@/lib/utils";
import { fullDateTime, relativeTime } from "@/lib/relative-time";
import { useListDealStageHistoryQuery } from "@/store/api/dealsApi";

const STEP = 10;

/**
 * Where the deal has been, newest first: "Negotiation, 4 days, moved by Sara". How long it stayed
 * is the time until the next move (or until now for the current stage). "Show more" loads
 * another ten.
 */
export function DealStageHistory({ id }: { id: string }) {
  const [limit, setLimit] = useState(STEP);
  const { currentData, data, isError, isFetching, refetch } =
    useListDealStageHistoryQuery({ id, limit });
  // Keep the rows while a bigger page loads.
  const view = currentData ?? data;

  if (!view) {
    return isError ? (
      <div className="grid justify-items-start gap-3">
        <Alert variant="destructive">
          <AlertDescription>Stage history could not be loaded.</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
          Retry
        </Button>
      </div>
    ) : (
      <div
        className="grid gap-3"
        aria-busy="true"
        aria-label="Loading stage history"
      >
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (view.items.length === 0)
    return (
      <p className="text-sm text-muted-foreground">No stage changes yet.</p>
    );

  return (
    <div className="grid min-w-0 gap-3">
      {isError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            Stage history could not be refreshed.
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <ol className="divide-y divide-border/60">
        {view.items.map((move, i) => {
          const newer = view.items[i - 1];
          const stayed = newer
            ? formatDistanceStrict(new Date(move.at), new Date(newer.at))
            : formatDistanceToNowStrict(new Date(move.at));
          return (
            <li key={move.id} className="grid min-w-0 gap-0.5 py-2.5 text-sm">
              <p className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    STAGE_DOT[move.to.type],
                  )}
                />
                <span className="min-w-0 font-medium wrap-anywhere">
                  {move.to.name}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  <span className="sr-only">for </span>
                  {stayed}
                  {newer ? null : " so far"}
                </span>
              </p>
              <p className="ps-4 text-xs text-muted-foreground">
                {move.by ? (
                  <>
                    {move.from ? "Moved" : "Added"} by {move.by.name}
                    {move.by.isActive ? "" : " (inactive)"}
                  </>
                ) : (
                  "Moved by the client, online"
                )}
                {" · "}
                <time dateTime={move.at} title={fullDateTime(move.at)}>
                  {relativeTime(move.at)}
                </time>
              </p>
            </li>
          );
        })}
      </ol>
      {view.items.length < view.total ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="justify-self-start"
          disabled={isFetching}
          onClick={() => setLimit(limit + STEP)}
        >
          {isFetching ? "Loading…" : "Show more"}
        </Button>
      ) : null}
    </div>
  );
}
