"use client";

import { useId } from "react";
import "./service-board.css";
import { useDroppable } from "@dnd-kit/core";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ServiceBoardCard } from "@/components/services/ServiceBoardCard";
import type { ServiceWorkHandlers } from "@/components/services/ServiceWorkActionsMenu";
import type { ServiceColumnState } from "@/hooks/useServiceBoard";
import {
  SERVICE_BOARD_LIMITS,
  SERVICE_COLUMN_DOT,
  SERVICE_CYCLE_STATUS_LABEL,
} from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type { ServiceBoardStatus, ServiceWorkCard } from "@/types";

const MAX_LIMIT = SERVICE_BOARD_LIMITS[SERVICE_BOARD_LIMITS.length - 1];

/**
 * One status column: header with a coloured dot, the status name and its count, a body that scrolls
 * on its own, and the whole column is the drop target (an empty one too). The Done column shows the
 * work finished in the last 30 days.
 */
export function ServiceBoardColumn({
  column,
  dragFromStatus,
  dragEnabled,
  activeId,
  canDragWork,
  suppressClick,
  handlers,
  isFetching,
  onShowMore,
}: {
  column: ServiceColumnState;
  /** Status of the card being dragged, or null. */
  dragFromStatus: ServiceBoardStatus | null;
  dragEnabled: boolean;
  activeId: string | null;
  canDragWork: (work: ServiceWorkCard) => boolean;
  suppressClick: () => boolean;
  handlers: ServiceWorkHandlers;
  isFetching: boolean;
  onShowMore: () => void;
}) {
  const { status, total } = column;
  const label = SERVICE_CYCLE_STATUS_LABEL[status];
  const headingId = useId();
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const highlight = isOver && dragFromStatus !== status;

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn(
        "relative flex w-[min(18rem,85vw)] shrink-0 snap-start flex-col rounded-xl bg-muted/50 transition-colors md:min-h-0 md:w-auto md:max-w-80 md:min-w-40 md:flex-1 md:basis-0",
        highlight && "bg-accent ring-2 ring-ring/60 ring-inset",
      )}
    >
      <header className="flex items-center gap-2 px-3 py-2.5">
        <span
          aria-hidden="true"
          className={cn("size-2 shrink-0 rounded-full", SERVICE_COLUMN_DOT[status])}
        />
        <h2
          id={headingId}
          className="min-w-0 truncate text-sm font-medium"
          title={label}
        >
          {label}
        </h2>
        <span className="ms-auto text-xs tabular-nums text-muted-foreground">
          {total}
          <span className="sr-only"> {total === 1 ? "item" : "items"}</span>
        </span>
      </header>
      {status === "DONE" ? (
        <p className="-mt-1.5 px-3 pb-1.5 text-xs text-muted-foreground">
          Done in the last 30 days
        </p>
      ) : null}
      <div className="service-board-column-scroll relative flex min-h-40 flex-1 flex-col gap-2 px-2 pb-2 md:min-h-0 md:overflow-y-auto">
        {column.items.length === 0 ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">
            No work here
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {column.items.map((work) => (
              <li key={work.id}>
                <ServiceBoardCard
                  work={work}
                  draggable={dragEnabled && canDragWork(work)}
                  isActive={activeId === work.id}
                  suppressClick={suppressClick}
                  handlers={handlers}
                />
              </li>
            ))}
          </ul>
        )}
        {column.hasMore ? (
          column.atMax ? (
            <p className="px-1 py-1 text-xs text-muted-foreground">
              Showing the first {MAX_LIMIT} of {total}. Use search or filters to
              narrow the list down.
            </p>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="self-start text-muted-foreground max-md:h-11"
              onClick={onShowMore}
              disabled={isFetching}
            >
              {isFetching ? "Loading…" : "Show more"}
              <span className="sr-only"> {label} work</span>
            </Button>
          )
        ) : null}
      </div>
    </section>
  );
}

/** A column while the first board is loading: the status name and three card shapes. */
export function ServiceBoardColumnSkeleton({
  status,
}: {
  status: ServiceBoardStatus;
}) {
  const label = SERVICE_CYCLE_STATUS_LABEL[status];
  return (
    <section
      aria-label={`Loading ${label} work`}
      className="flex w-[min(18rem,85vw)] shrink-0 snap-start flex-col rounded-xl bg-muted/50 md:min-h-0 md:w-auto md:max-w-80 md:min-w-40 md:flex-1 md:basis-0"
    >
      <header className="flex items-center gap-2 px-3 py-2.5">
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-full bg-muted-foreground/30"
        />
        <h2 className="min-w-0 truncate text-sm font-medium">{label}</h2>
      </header>
      <div className="flex flex-col gap-2 px-2 pb-2">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-lg" />
        ))}
      </div>
    </section>
  );
}
