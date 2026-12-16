"use client";

import { useId } from "react";
import "./lead-board.css";
import { useDroppable } from "@dnd-kit/core";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LEAD_STATUS_DOT } from "@/components/leads/LeadStatusBadge";
import { LeadBoardCard } from "@/components/leads/LeadBoardCard";
import type { LeadRowHandlers } from "@/components/leads/LeadActionsMenu";
import type { BoardColumnState } from "@/hooks/useLeadBoard";
import { BOARD_MAX_LIMIT } from "@/hooks/useLeadBoard";
import { LEAD_STATUS_LABEL } from "@/lib/leads";
import { cn } from "@/lib/utils";
import type { LeadListItem, LeadStatus } from "@/types";

/**
 * One status column: header with the status and its count, a body that scrolls on its own, and
 * the whole column is the drop target (an empty one too). Converted never takes a drop, because
 * converting needs a company and a contact.
 */
export function LeadBoardColumn({
  column,
  dropEnabled,
  dragFrom,
  dragEnabled,
  activeId,
  canDragLead,
  suppressClick,
  handlers,
}: {
  column: BoardColumnState;
  /** False in the archived view. */
  dropEnabled: boolean;
  /** Status of the card being dragged, or null. */
  dragFrom: LeadStatus | null;
  dragEnabled: boolean;
  activeId: string | null;
  canDragLead: (lead: LeadListItem) => boolean;
  suppressClick: () => boolean;
  handlers: LeadRowHandlers;
}) {
  const { status } = column;
  const headingId = useId();
  const canDrop = dropEnabled && status !== "CONVERTED";
  const { setNodeRef, isOver } = useDroppable({
    id: status,
    disabled: !canDrop,
  });
  const label = LEAD_STATUS_LABEL[status];
  const dragging = dragFrom !== null;
  const highlight = isOver && canDrop && dragFrom !== status;
  const { total } = column;

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn(
        "relative flex w-[min(18rem,85vw)] shrink-0 snap-start flex-col rounded-xl bg-muted/50 transition-colors md:min-h-0 md:w-auto md:max-w-96 md:min-w-52 md:flex-1 md:basis-0",
        highlight && "bg-accent ring-2 ring-ring/60 ring-inset",
        dragging && !canDrop && dragEnabled && "opacity-60",
      )}
    >
      <header className="flex items-center gap-2 px-3 py-2.5">
        <span
          aria-hidden="true"
          className={cn("size-2 shrink-0 rounded-full", LEAD_STATUS_DOT[status])}
        />
        <h2
          id={headingId}
          className="min-w-0 truncate text-sm font-medium"
          title={label}
        >
          {label}
        </h2>
        <span className="ms-auto text-xs tabular-nums text-muted-foreground">
          {total === undefined ? null : (
            <>
              {total}
              <span className="sr-only"> {total === 1 ? "lead" : "leads"}</span>
            </>
          )}
        </span>
      </header>
      <div
        className="lead-board-column-scroll relative flex min-h-40 flex-1 flex-col gap-2 px-2 pb-2 md:min-h-0 md:overflow-y-auto"
        aria-busy={column.isLoading}
      >
        {column.isLoading ? (
          <div aria-label={`Loading ${label} leads`} className="flex flex-col gap-2">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-lg" />
            ))}
          </div>
        ) : column.isError ? (
          <div role="alert" className="flex flex-col items-start gap-2 p-1 text-sm">
            <p className="text-muted-foreground">
              {label} leads could not be loaded.
            </p>
            <Button
              size="sm"
              variant="secondary"
              onClick={column.retry}
              disabled={column.isFetching}
            >
              Retry
            </Button>
          </div>
        ) : (
          <>
            {column.items.length === 0 ? (
              <p className="px-1 py-2 text-sm text-muted-foreground">
                No leads
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {column.items.map((lead) => (
                  <li key={lead.id}>
                    <LeadBoardCard
                      lead={lead}
                      draggable={dragEnabled && canDragLead(lead)}
                      isActive={activeId === lead.id}
                      suppressClick={suppressClick}
                      handlers={handlers}
                    />
                  </li>
                ))}
              </ul>
            )}
            {column.isStale ? (
              <div role="alert" className="flex items-center gap-2 px-1 text-xs">
                <span className="text-muted-foreground">
                  Could not load more.
                </span>
                <Button size="xs" variant="secondary" onClick={column.retry}>
                  Retry
                </Button>
              </div>
            ) : null}
            {column.hasMore ? (
              column.atMax ? (
                <p className="px-1 py-1 text-xs text-muted-foreground">
                  Showing the first {BOARD_MAX_LIMIT} of {column.total}. Use
                  search or filters to narrow the list down.
                </p>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="self-start text-muted-foreground"
                  onClick={column.showMore}
                  disabled={column.isFetching}
                >
                  {column.isFetching ? "Loading…" : "Show more"}
                  <span className="sr-only"> {label} leads</span>
                </Button>
              )
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
