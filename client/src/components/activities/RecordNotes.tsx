"use client";

import { useId, type RefObject } from "react";
import { ActivityComposer } from "@/components/activities/ActivityComposer";
import { ActivityCompactEntry } from "@/components/activities/ActivityEntry";
import { useActivityDialogs } from "@/components/activities/useActivityDialogs";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetTimelineInfiniteQuery } from "@/store/api/activitiesApi";
import type { ReassignEntity, TimelineActivity } from "@/types";

/**
 * The notes panel on a record's Overview: add a note or log a call, meeting or email, and the entries in a dense
 * list (changes are left to the Activity tab). On a lead it reads the same query as the next-step
 * hint, so the two never disagree.
 */
export function RecordNotes({
  entity,
  recordId,
  recordName,
  canAdd,
  onAttach,
  noteRef,
}: {
  entity: ReassignEntity;
  recordId: string;
  recordName: string;
  canAdd: boolean;
  onAttach?: () => void;
  noteRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const headingId = useId();
  const { log, edit, remove, dialogs, fallbackRef } = useActivityDialogs({
    entity,
    id: recordId,
    name: recordName,
  });
  const {
    data,
    isError,
    isFetching,
    isFetchNextPageError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useGetTimelineInfiniteQuery(
    { entity, id: recordId, show: "ACTIVITIES" },
    { refetchOnMountOrArgChange: true },
  );

  const entries: TimelineActivity[] = [];
  const seen = new Set<string>();
  for (const page of data?.pages ?? []) {
    for (const item of page.items) {
      if (item.kind !== "ACTIVITY" || seen.has(item.id)) continue;
      seen.add(item.id);
      entries.push(item);
    }
  }

  return (
    <ContentSurface aria-labelledby={headingId} className="min-w-0">
      <h2
        ref={(node) => {
          fallbackRef.current = node;
        }}
        id={headingId}
        tabIndex={-1}
        className="text-lg font-semibold tracking-tight outline-none"
      >
        Notes and calls
      </h2>
      {canAdd && (
        <div className="mt-3">
          <ActivityComposer
            entity={entity}
            recordId={recordId}
            noteRef={noteRef}
            onAttach={onAttach}
            onLog={log}
          />
        </div>
      )}
      {isError && (
        <div className="mt-4 flex flex-wrap items-start gap-2">
          <Alert variant="destructive">
            <AlertDescription>
              {isFetchNextPageError
                ? "Could not load more."
                : "Could not load notes and calls."}
            </AlertDescription>
          </Alert>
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
        </div>
      )}
      {!data && !isError && (
        <Skeleton
          className="mt-4 h-16 w-full"
          aria-label="Loading notes and calls"
        />
      )}
      {data && entries.length === 0 && !isError && (
        <p className="mt-4 text-sm text-muted-foreground">Nothing here yet.</p>
      )}
      {entries.length > 0 && (
        <ol className="mt-2 divide-y divide-border/60">
          {entries.map((activity) => (
            <ActivityCompactEntry
              key={activity.id}
              activity={activity}
              onEdit={edit}
              onDelete={remove}
            />
          ))}
        </ol>
      )}
      {hasNextPage && !isFetchNextPageError && (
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
      {dialogs}
    </ContentSurface>
  );
}
