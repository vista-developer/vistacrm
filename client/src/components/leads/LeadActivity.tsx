"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  Add01Icon,
  Archive02Icon,
  Attachment01Icon,
  Edit02Icon,
  Note01Icon,
  UserSwitchIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { HistoryEntry } from "@/components/common/RecordHistory";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetMeQuery } from "@/store/api/authApi";
import { useGetLeadActivityInfiniteQuery } from "@/store/api/leadsApi";
import type { HistoryItem } from "@/types";

const MARKERS = {
  CREATED: Add01Icon,
  CONVERTED: UserSwitchIcon,
  CONVERSION_UNDONE: UserSwitchIcon,
  UPDATED: Edit02Icon,
  ARCHIVED: Archive02Icon,
  UNARCHIVED: Archive02Icon,
  REASSIGNED: UserSwitchIcon,
  NOTE_EDITED: Note01Icon,
  NOTE_DELETED: Note01Icon,
  FILE_ADDED: Attachment01Icon,
  FILE_DELETED: Attachment01Icon,
} satisfies Record<HistoryItem["action"], typeof Add01Icon>;

function dateFormatters(timeZone: string) {
  const init = (zone: string) => ({
    day: new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
    clock: new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }),
  });
  try {
    return init(timeZone);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return init("Asia/Dubai");
  }
}

export function LeadActivity({ leadId }: { leadId: string }) {
  const { data: me } = useGetMeQuery();
  const timeZone = me?.company.timezone ?? "Asia/Dubai";
  const { day, clock } = useMemo(() => dateFormatters(timeZone), [timeZone]);
  const {
    data,
    isError,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    isFetchNextPageError,
    fetchNextPage,
    refetch,
  } = useGetLeadActivityInfiniteQuery(leadId, {
    refetchOnMountOrArgChange: true,
  });
  const viewport = useRef<HTMLElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const preventFileNavigation = (event: DragEvent) => {
      if (
        event.dataTransfer?.types.includes("Files") ||
        event.dataTransfer?.files.length
      ) {
        event.preventDefault();
      }
    };
    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", preventFileNavigation);
    return () => {
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", preventFileNavigation);
    };
  }, []);

  useEffect(() => {
    if (
      !viewport.current ||
      !end.current ||
      !hasNextPage ||
      isFetching ||
      isFetchNextPageError
    )
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void fetchNextPage();
      },
      { root: viewport.current, rootMargin: "0px 0px 120px 0px" },
    );
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetching, isFetchNextPageError]);

  const days = new Map<string, HistoryItem[]>();
  const seen = new Set<string>();
  for (const page of data?.pages ?? []) {
    for (const item of page.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const date = day.format(new Date(item.at));
      const entries = days.get(date);
      if (entries) entries.push(item);
      else days.set(date, [item]);
    }
  }

  return (
    <ContentSurface
      ref={viewport}
      aria-label="Lead activity timeline"
      tabIndex={0}
      className="max-h-[calc(100dvh-10.5rem-env(safe-area-inset-bottom))] min-h-40 overflow-y-auto overscroll-y-contain focus-visible:outline-2 focus-visible:outline-ring md:max-h-[calc(100dvh-8rem)]"
    >
      {isError && (
        <Alert variant="destructive" className="mb-3">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {isFetchNextPageError
              ? "Could not load more activity."
              : "Could not load activity."}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() =>
                void (isFetchNextPageError ? fetchNextPage() : refetch())
              }
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {!data && !isError && (
        <div
          className="grid gap-4"
          aria-busy="true"
          aria-label="Loading activity"
        >
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-9 w-2/3" />
        </div>
      )}
      {data && days.size === 0 && !isError && (
        <p className="text-sm text-muted-foreground">
          No activity recorded yet.
        </p>
      )}
      <div className="mx-auto grid max-w-4xl gap-5">
        {Array.from(days, ([date, entries]) => (
          <div key={date}>
            <div className="flex items-center gap-3 sm:ms-[5.25rem]">
              <h2 className="flex shrink-0 items-center gap-2 text-xs font-semibold tracking-wide">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-primary"
                />
                {date}
              </h2>
              <span aria-hidden="true" className="h-px flex-1 bg-border/70" />
            </div>
            <ol className="relative mt-2 before:absolute before:inset-y-3 before:start-4 before:w-px before:bg-border sm:before:start-[6.25rem]">
              {entries.map((item) => (
                <HistoryEntry
                  key={item.id}
                  row={item}
                  entity="LEADS"
                  timeline={{
                    clock: clock.format(new Date(item.at)),
                    marker: (
                      <HugeiconsIcon
                        icon={MARKERS[item.action]}
                        className="size-4"
                      />
                    ),
                  }}
                />
              ))}
            </ol>
          </div>
        ))}
        {hasNextPage && (
          <div
            ref={end}
            className="min-h-px text-center text-xs text-muted-foreground"
            role="status"
          >
            {isFetchingNextPage ? "Loading more activity…" : null}
          </div>
        )}
      </div>
    </ContentSurface>
  );
}
