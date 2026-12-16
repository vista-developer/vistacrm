"use client";

import { useEffect, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import "./deal-board.css";
import {
  DealBoardCardPreview,
} from "@/components/deals/DealBoardCard";
import {
  DealBoardColumn,
  DealBoardColumnSkeleton,
} from "@/components/deals/DealBoardColumn";
import type { DealRowHandlers } from "@/components/deals/DealActionsMenu";
import type { DealBoardData } from "@/hooks/useDealBoard";
import { cn } from "@/lib/utils";
import type { DealListItem, StageRef } from "@/types";

/**
 * Only the column under the pointer counts. Won is a disabled drop target, so over it (or outside
 * the board) nothing is hit and the card flies back, instead of landing in a neighbour. There is
 * no rectangle fallback on purpose.
 */
const collision: CollisionDetection = pointerWithin;

/** The board region, where focus goes if a moved card is no longer on the board. */
export const DEAL_BOARD_REGION_ID = "deal-board-region";

/** A click this soon after a drag ended is the end of the drag, not a click on the card. */
const CLICK_AFTER_DRAG_MS = 300;

/**
 * The deals board. It draws the columns and handles dragging; the page owns the data, the dialogs
 * and what a move does (`onMove`). Mouse drags start after a few pixels, touch after a press and
 * hold. Keyboard and screen reader users move a card with "Change stage" in its menu.
 */
export function DealBoard({
  board,
  dragEnabled,
  onMove,
  handlers,
}: {
  board: DealBoardData;
  /** False in the archived view. */
  dragEnabled: boolean;
  /** A card was dropped on another column. Must start the move synchronously. */
  onMove: (deal: DealListItem, to: StageRef) => void;
  handlers: DealRowHandlers;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
  );
  const [active, setActive] = useState<{
    deal: DealListItem;
    width: number | undefined;
  } | null>(null);
  // The card was dropped on another column, where it is already drawn: no flying back.
  const [moved, setMoved] = useState(false);
  // Changing the key ends a drag that is still going when the page is hidden.
  const [epoch, setEpoch] = useState(0);
  const dragging = useRef(false);
  const clickBlockedUntil = useRef(0);

  useEffect(
    () => () => {
      if (!dragging.current) return;
      dragging.current = false;
      setActive(null);
      setEpoch((n) => n + 1);
    },
    [],
  );

  const findDeal = (id: string | number): DealListItem | undefined => {
    for (const column of board.columns) {
      const deal = column.items.find((i) => i.id === id);
      if (deal) return deal;
    }
    return undefined;
  };
  const stageOf = (id: string | number): StageRef | undefined =>
    board.columns.find((c) => c.stage.id === id)?.stage;

  function handleStart({ active: item }: DragStartEvent) {
    const deal = findDeal(item.id);
    if (!deal) return;
    dragging.current = true;
    setMoved(false);
    setActive({ deal, width: item.rect.current.initial?.width });
  }

  function handleEnd({ active: item, over }: DragEndEvent) {
    dragging.current = false;
    clickBlockedUntil.current = Date.now() + CLICK_AFTER_DRAG_MS;
    const deal = active?.deal ?? findDeal(item.id);
    const target = over ? stageOf(over.id) : undefined;
    // Won is never a target (it is not droppable either; this is the second guard).
    const to = target && target.type !== "WON" ? target : null;
    const drops = Boolean(deal && to && to.id !== deal.stage.id);
    // All of this runs in the same render as the end of the drag.
    setMoved(drops);
    setActive(null);
    if (deal && to && drops) onMove(deal, to);
  }

  function handleCancel() {
    dragging.current = false;
    clickBlockedUntil.current = Date.now() + CLICK_AFTER_DRAG_MS;
    setMoved(false);
    setActive(null);
  }

  const nameOf = (id: string | number) => findDeal(id)?.title ?? "Deal";
  const columnOf = (id: string | number) => stageOf(id)?.name ?? null;
  // Names, never ids.
  const announcements: Announcements = {
    onDragStart: ({ active: item }) => `Picked up ${nameOf(item.id)}.`,
    onDragOver: ({ active: item, over }) =>
      over && columnOf(over.id)
        ? `${nameOf(item.id)} is over ${columnOf(over.id)}.`
        : undefined,
    onDragEnd: ({ active: item, over }) =>
      over && columnOf(over.id)
        ? `${nameOf(item.id)} dropped on ${columnOf(over.id)}.`
        : `${nameOf(item.id)} dropped. Nothing changed.`,
    onDragCancel: ({ active: item }) =>
      `Moving cancelled. ${nameOf(item.id)} stays where it was.`,
  };

  return (
    <DndContext
      key={epoch}
      id="deal-board"
      sensors={sensors}
      collisionDetection={collision}
      accessibility={{ announcements }}
      onDragStart={handleStart}
      onDragEnd={handleEnd}
      onDragCancel={handleCancel}
    >
      <div
        id={DEAL_BOARD_REGION_ID}
        tabIndex={-1}
        role="group"
        aria-label="Deals board"
        aria-busy={board.isLoading}
        className={cn(
          "deal-board-scroll relative flex outline-none gap-3 overflow-x-auto overflow-y-hidden p-3 md:min-h-0 md:flex-1 md:items-stretch lg:p-4",
          "max-md:items-start max-md:snap-x max-md:snap-proximity",
          active && "max-md:snap-none",
        )}
      >
        {board.hasData
          ? board.columns.map((column) => (
              <DealBoardColumn
                key={column.stage.id}
                column={column}
                dropEnabled={dragEnabled}
                dragFromStageId={active?.deal.stage.id ?? null}
                dragEnabled={dragEnabled}
                activeId={active?.deal.id ?? null}
                canDragDeal={(deal) =>
                  deal.actions.move &&
                  deal.stage.type !== "WON" &&
                  !deal.archivedAt &&
                  !board.isMoving(deal.id)
                }
                suppressClick={() => Date.now() < clickBlockedUntil.current}
                handlers={handlers}
                isFetching={board.isFetching}
                onShowMore={board.showMore}
              />
            ))
          : board.placeholderStages.length > 0
            ? board.placeholderStages.map((stage) => (
                <DealBoardColumnSkeleton key={stage.id} name={stage.name} />
              ))
            : Array.from({ length: 5 }, (_, i) => (
                <DealBoardColumnSkeleton key={i} />
              ))}
      </div>
      <DragOverlay dropAnimation={moved ? null : undefined}>
        {active ? (
          <DealBoardCardPreview deal={active.deal} width={active.width} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
