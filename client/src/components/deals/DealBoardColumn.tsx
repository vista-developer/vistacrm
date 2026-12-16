"use client";

import { useId } from "react";
import "./deal-board.css";
import { useDroppable } from "@dnd-kit/core";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { STAGE_DOT } from "@/components/pipelines/StageBadge";
import { DealBoardCard } from "@/components/deals/DealBoardCard";
import type { DealRowHandlers } from "@/components/deals/DealActionsMenu";
import type { DealColumnState } from "@/hooks/useDealBoard";
import { DEAL_BOARD_LIMITS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { DealListItem } from "@/types";

const MAX_LIMIT = DEAL_BOARD_LIMITS[DEAL_BOARD_LIMITS.length - 1];

/**
 * One stage column: header with a coloured dot, the stage name and its count, a body that
 * scrolls on its own, and the whole column is the drop target (an empty one too). Won never takes
 * a drop: a deal is won when its first payment is recorded.
 */
export function DealBoardColumn({
  column,
  dropEnabled,
  dragFromStageId,
  dragEnabled,
  activeId,
  canDragDeal,
  suppressClick,
  handlers,
  isFetching,
  onShowMore,
}: {
  column: DealColumnState;
  /** False in the archived view. */
  dropEnabled: boolean;
  /** Stage of the card being dragged, or null. */
  dragFromStageId: string | null;
  dragEnabled: boolean;
  activeId: string | null;
  canDragDeal: (deal: DealListItem) => boolean;
  suppressClick: () => boolean;
  handlers: DealRowHandlers;
  isFetching: boolean;
  onShowMore: () => void;
}) {
  const { stage, total } = column;
  const headingId = useId();
  const canDrop = dropEnabled && stage.type !== "WON";
  const { setNodeRef, isOver } = useDroppable({
    id: stage.id,
    disabled: !canDrop,
  });
  const dragging = dragFromStageId !== null;
  const highlight = isOver && canDrop && dragFromStageId !== stage.id;

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn(
        "relative flex w-[min(18rem,85vw)] shrink-0 snap-start flex-col rounded-xl bg-muted/50 transition-colors md:min-h-0 md:w-auto md:max-w-80 md:min-w-40 md:flex-1 md:basis-0",
        highlight && "bg-accent ring-2 ring-ring/60 ring-inset",
        dragging && !canDrop && dragEnabled && "opacity-60",
      )}
    >
      <header className="flex items-center gap-2 px-3 py-2.5">
        <span
          aria-hidden="true"
          className={cn("size-2 shrink-0 rounded-full", STAGE_DOT[stage.type])}
        />
        <h2
          id={headingId}
          className="min-w-0 truncate text-sm font-medium"
          title={stage.name}
        >
          {stage.name}
        </h2>
        <span className="ms-auto text-xs tabular-nums text-muted-foreground">
          {total === undefined ? null : (
            <>
              {total}
              <span className="sr-only"> {total === 1 ? "deal" : "deals"}</span>
            </>
          )}
        </span>
      </header>
      <div className="deal-board-column-scroll relative flex min-h-40 flex-1 flex-col gap-2 px-2 pb-2 md:min-h-0 md:overflow-y-auto">
        {column.items.length === 0 ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">No deals</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {column.items.map((deal) => (
              <li key={deal.id}>
                <DealBoardCard
                  deal={deal}
                  draggable={dragEnabled && canDragDeal(deal)}
                  isActive={activeId === deal.id}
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
              className="self-start text-muted-foreground"
              onClick={onShowMore}
              disabled={isFetching}
            >
              {isFetching ? "Loading…" : "Show more"}
              <span className="sr-only"> {stage.name} deals</span>
            </Button>
          )
        ) : null}
      </div>
    </section>
  );
}

/** A column while the first board is loading: the stage name (when known) and three card shapes. */
export function DealBoardColumnSkeleton({ name }: { name?: string }) {
  return (
    <section
      aria-label={name ? `Loading ${name} deals` : "Loading deals"}
      className="flex w-[min(18rem,85vw)] shrink-0 snap-start flex-col rounded-xl bg-muted/50 md:min-h-0 md:w-auto md:max-w-80 md:min-w-40 md:flex-1 md:basis-0"
    >
      <header className="flex items-center gap-2 px-3 py-2.5">
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-full bg-muted-foreground/30"
        />
        {name ? (
          <h2 className="min-w-0 truncate text-sm font-medium">{name}</h2>
        ) : (
          <Skeleton className="h-4 w-20" />
        )}
      </header>
      <div className="flex flex-col gap-2 px-2 pb-2">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-lg" />
        ))}
      </div>
    </section>
  );
}
