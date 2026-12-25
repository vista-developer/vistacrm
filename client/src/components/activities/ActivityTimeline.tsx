"use client";

import { useEffect, useMemo, useRef } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  Archive02Icon,
  Attachment01Icon,
  Edit02Icon,
  UserSwitchIcon,
} from "@hugeicons/core-free-icons";
import {
  ActivityEntry,
  type ActivityHandlers,
} from "@/components/activities/ActivityEntry";
import { HistoryEntry } from "@/components/common/HistoryEntry";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { ACTIVITY_ICON, timelineKey } from "@/lib/activities";
import { dateFormatters } from "@/lib/company-time";
import { useGetTimelineInfiniteQuery } from "@/store/api/activitiesApi";
import type {
  HistoryAction,
  ReassignEntity,
  TimelineChange,
  TimelineItem,
  TimelineShow,
} from "@/types";

const CHANGE_MARKER = {
  CREATED: Add01Icon,
  CONVERTED: UserSwitchIcon,
  CONVERSION_UNDONE: UserSwitchIcon,
  UPDATED: Edit02Icon,
  ARCHIVED: Archive02Icon,
  UNARCHIVED: Archive02Icon,
  REASSIGNED: UserSwitchIcon,
  ASSIGNMENT_KEPT: UserSwitchIcon,
  FILE_ADDED: Attachment01Icon,
  FILE_RENAMED: Attachment01Icon,
  FILE_DELETED: Attachment01Icon,
} satisfies Partial<Record<HistoryAction, typeof Add01Icon>>;

function changeMarker(change: TimelineChange) {
  if (change.action === "ACTIVITY_EDITED" || change.action === "ACTIVITY_DELETED")
    return ACTIVITY_ICON[change.activityType ?? "NOTE"];
  // An action this build does not know still gets an icon, so the timeline never breaks.
  const known: Partial<Record<HistoryAction, typeof Add01Icon>> = CHANGE_MARKER;
  return known[change.action] ?? Edit02Icon;
}

/**
 * The record's activity, newest first: day headings, clock times in the company's time zone, and
 * activities and changes in one list. It loads older entries as the end comes into view, and
 * through a "Show older" button for people who do not scroll. The page scrolls, not this list.
 */
export function ActivityTimeline({
  entity,
  id,
  show = "ALL",
  onEdit,
  onDelete,
}: {
  entity: ReassignEntity;
  id: string;
} & { show?: TimelineShow } & ActivityHandlers) {
  const timeZone = useCompanyTimeZone();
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
  } = useGetTimelineInfiniteQuery(
    { entity, id, show },
    { refetchOnMountOrArgChange: true },
  );
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!end.current || !hasNextPage || isFetching || isError) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void fetchNextPage();
      },
      { rootMargin: "0px 0px 240px 0px" },
    );
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetching, isError]);

  // Pages can overlap when an entry's time changes between requests, so repeats are dropped.
  const days = new Map<string, TimelineItem[]>();
  const seen = new Set<string>();
  for (const page of data?.pages ?? []) {
    for (const item of page.items) {
      const key = timelineKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      const date = day.format(new Date(item.at));
      const entries = days.get(date);
      if (entries) entries.push(item);
      else days.set(date, [item]);
    }
  }

  return (
    <div className="min-w-0">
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
        <p className="text-sm text-muted-foreground">Nothing here yet.</p>
      )}
      <div className="grid gap-5">
        {Array.from(days, ([date, entries]) => (
          <section key={date} aria-label={date}>
            <div className="flex items-center gap-3 sm:ms-[5.25rem]">
              <h3 className="flex shrink-0 items-center gap-2 text-xs font-semibold tracking-wide">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-primary"
                />
                {date}
              </h3>
              <span aria-hidden="true" className="h-px flex-1 bg-border/70" />
            </div>
            <ol className="relative mt-2 before:absolute before:inset-y-3 before:start-4 before:w-px before:bg-border sm:before:start-[6.25rem]">
              {entries.map((item) =>
                item.kind === "ACTIVITY" ? (
                  <ActivityEntry
                    key={timelineKey(item)}
                    activity={item}
                    clock={clock.format(new Date(item.at))}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                ) : (
                  <HistoryEntry
                    key={timelineKey(item)}
                    row={item}
                    entity={entity}
                    clock={clock.format(new Date(item.at))}
                    marker={
                      <HugeiconsIcon
                        icon={changeMarker(item)}
                        className="size-4"
                      />
                    }
                  />
                ),
              )}
            </ol>
          </section>
        ))}
        {hasNextPage && (
          <div
            ref={end}
            className="flex min-h-px justify-center"
            role="status"
          >
            {isFetchingNextPage ? (
              <span className="text-xs text-muted-foreground">
                Loading more activity…
              </span>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isFetching}
                onClick={() => void fetchNextPage()}
              >
                Show older
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
