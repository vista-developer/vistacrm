"use client";

import { useId, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  MoreHorizontalIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons";
import { FollowUpRow } from "@/components/follow-ups/FollowUpRow";
import { useFollowUpDialogs } from "@/components/follow-ups/useFollowUpDialogs";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  RECORD_FOLLOW_UPS_PAGE,
  useRecordFollowUps,
} from "@/hooks/useRecordFollowUps";
import { usePermission } from "@/hooks/usePermission";
import { useStartFollowUpPlan } from "@/hooks/useStartFollowUpPlan";
import type { FollowUpItem, ReassignEntity } from "@/types";

type Handlers = ReturnType<typeof useFollowUpDialogs>;

/** The finished and cancelled follow-ups, loaded only when asked for. */
function FinishedFollowUps({
  entity,
  recordId,
  ownerId,
  handlers,
}: {
  entity: ReassignEntity;
  recordId: string;
  ownerId: string;
  handlers: Handlers;
}) {
  const [limit, setLimit] = useState(RECORD_FOLLOW_UPS_PAGE);
  const { data, isError, isFetching, refetch } = useRecordFollowUps(
    entity,
    recordId,
    { status: "CLOSED", limit },
  );
  if (isError && !data) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p className="text-destructive">Finished follow-ups could not be loaded.</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }
  if (!data) return <Skeleton className="h-12 w-full" aria-label="Loading finished follow-ups" />;
  return (
    <div>
      {data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing finished yet.</p>
      ) : (
        <ul aria-label="Finished follow-ups" className="divide-y divide-border/60">
          {data.items.map((item) => (
            <FollowUpRow
              key={item.id}
              item={item}
              handlers={handlers}
              recordId={recordId}
              ownerId={ownerId}
            />
          ))}
        </ul>
      )}
      {data.total > data.items.length ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isFetching}
          onClick={() => setLimit(limit + RECORD_FOLLOW_UPS_PAGE)}
        >
          Show more
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The follow-ups card at the top of a record's Overview, above "Notes and calls". On a lead the
 * automatic plan comes first, every step in order (finished ones ticked, only the current one can
 * be ticked), then the follow-ups people added. A company or contact also shows those of its
 * deals and contacts, with a link to where each belongs. Reads follow-ups only; every change
 * goes through `useFollowUpDialogs`, so the lead header, the lists and Activity refresh with it.
 *
 * `canEdit` is the record's own edit right; Add also needs `TASKS` create. `onUnreachable` (leads)
 * opens the "Could not reach them" dialog after the last step went unanswered.
 */
export function RecordFollowUps({
  entity,
  recordId,
  recordName,
  ownerId,
  canEdit,
  onUnreachable,
}: {
  entity: ReassignEntity;
  recordId: string;
  recordName: string;
  ownerId: string;
  canEdit: boolean;
  onUnreachable?: () => void;
}) {
  const headingId = useId();
  const canCreate = usePermission("TASKS", "create");
  const [limit, setLimit] = useState(RECORD_FOLLOW_UPS_PAGE);
  const [showFinished, setShowFinished] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const handlers = useFollowUpDialogs();
  const { fallbackRef } = handlers;
  const { data, isError, isFetching, refetch } = useRecordFollowUps(
    entity,
    recordId,
    { limit },
  );
  const { start, isStarting } = useStartFollowUpPlan(recordId);

  const plan = data?.plan ?? null;
  const steps = plan?.steps ?? [];
  const current = steps.find((step) => step.status === "OPEN")?.plan ?? null;
  const left = steps.filter(
    (step) => step.status === "OPEN" || step.status === "WAITING",
  ).length;
  const empty =
    data !== undefined && data.items.length === 0 && steps.length === 0;
  const canStart = plan?.actions.start === true;
  const canStop = plan?.actions.stop === true;
  const showAdd = canEdit && canCreate;

  return (
    <ContentSurface aria-labelledby={headingId} className="min-w-0">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h2
            ref={(node) => {
              fallbackRef.current = node;
            }}
            id={headingId}
            tabIndex={-1}
            className="text-lg font-semibold tracking-tight outline-none"
          >
            Next follow-ups
          </h2>
          {current ? (
            <span className="text-xs text-muted-foreground">
              Step {current.step} of {current.total}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {showAdd ? (
            <Button
              ref={addButton}
              type="button"
              variant="outline"
              size="sm"
              aria-label="Add follow-up"
              onClick={() =>
                handlers.add(
                  { entity, id: recordId, name: recordName },
                  addButton.current,
                )
              }
            >
              <HugeiconsIcon
                icon={Add01Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Add
            </Button>
          ) : null}
          {canStop ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    ref={menuButton}
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Follow-up plan options"
                  />
                }
              >
                <HugeiconsIcon icon={MoreHorizontalIcon} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() =>
                    handlers.stopPlan(recordId, left, menuButton.current)
                  }
                >
                  Stop plan
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {isError && !data ? (
        <div className="mt-4 flex flex-wrap items-start gap-2">
          <Alert variant="destructive">
            <AlertDescription>Follow-ups could not be loaded</AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </div>
      ) : null}
      {!data && !isError ? (
        <Skeleton className="mt-4 h-16 w-full" aria-label="Loading follow-ups" />
      ) : null}

      {data && steps.length > 0 ? (
        <ol aria-label="Follow-up plan" className="mt-2 divide-y divide-border/60">
          {steps.map((step: FollowUpItem) => (
            <FollowUpRow
              key={step.id}
              item={step}
              handlers={handlers}
              recordId={recordId}
              ownerId={ownerId}
            />
          ))}
        </ol>
      ) : null}
      {plan?.suggestUnreachable && onUnreachable ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <p>No answer after {steps.length} follow-ups.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onUnreachable}
          >
            Mark as unqualified
          </Button>
        </div>
      ) : null}
      {data && data.items.length > 0 ? (
        <ul
          aria-label="Follow-ups"
          className={
            steps.length > 0
              ? "mt-1 divide-y divide-border/60 border-t border-border/60"
              : "mt-2 divide-y divide-border/60"
          }
        >
          {data.items.map((item) => (
            <FollowUpRow
              key={item.id}
              item={item}
              handlers={handlers}
              recordId={recordId}
              ownerId={ownerId}
            />
          ))}
        </ul>
      ) : null}
      {data && data.total > data.items.length ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isFetching}
          onClick={() => setLimit(limit + RECORD_FOLLOW_UPS_PAGE)}
        >
          Show more
        </Button>
      ) : null}
      {empty ? (
        <div className="mt-3 flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">Nothing planned.</p>
          {canStart ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isStarting}
              onClick={() => void start()}
            >
              <HugeiconsIcon
                icon={PlayIcon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              {isStarting ? "Starting…" : "Start follow-up plan"}
            </Button>
          ) : null}
        </div>
      ) : null}

      {data ? (
        <div className="mt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-3"
            aria-expanded={showFinished}
            onClick={() => setShowFinished(!showFinished)}
          >
            {showFinished ? "Hide finished" : "Show finished"}
          </Button>
          {showFinished ? (
            <FinishedFollowUps
              entity={entity}
              recordId={recordId}
              ownerId={ownerId}
              handlers={handlers}
            />
          ) : null}
        </div>
      ) : null}
      {handlers.dialogs}
    </ContentSurface>
  );
}
