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
import "./service-board.css";
import { ServiceBoardCardPreview } from "@/components/services/ServiceBoardCard";
import {
  ServiceBoardColumn,
  ServiceBoardColumnSkeleton,
} from "@/components/services/ServiceBoardColumn";
import type { ServiceWorkHandlers } from "@/components/services/ServiceWorkActionsMenu";
import type { ServiceBoardData } from "@/hooks/useServiceBoard";
import {
  SERVICE_BOARD_STATUSES,
  SERVICE_CYCLE_STATUS_LABEL,
} from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type { ServiceBoardStatus, ServiceWorkCard } from "@/types";

/**
 * Only the column under the pointer counts. Over nothing (outside the board) the card flies back,
 * instead of landing in a neighbour. There is no rectangle fallback on purpose.
 */
const collision: CollisionDetection = pointerWithin;

/** The board region, where focus goes if a moved card is no longer on the board. */
export const SERVICE_BOARD_REGION_ID = "service-board-region";

/** A click this soon after a drag ended is the end of the drag, not a click on the card. */
const CLICK_AFTER_DRAG_MS = 300;

function isBoardStatus(id: string | number): id is ServiceBoardStatus {
  return SERVICE_BOARD_STATUSES.some((s) => s === id);
}

/**
 * The services board. It draws the columns and handles dragging; the page owns the data, the
 * dialogs and what a move does (`onMove`). Mouse drags start after a few pixels, touch after a
 * press and hold. Keyboard and screen reader users move a card with "Move to" in its menu.
 */
export function ServiceBoard({
  board,
  onMove,
  handlers,
}: {
  board: ServiceBoardData;
  /** A card was dropped on another column. Must start the move synchronously. */
  onMove: (work: ServiceWorkCard, to: ServiceBoardStatus) => void;
  handlers: ServiceWorkHandlers;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
  );
  const [active, setActive] = useState<{
    work: ServiceWorkCard;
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

  const findWork = (id: string | number): ServiceWorkCard | undefined => {
    for (const column of board.columns) {
      const work = column.items.find((i) => i.id === id);
      if (work) return work;
    }
    return undefined;
  };

  function handleStart({ active: item }: DragStartEvent) {
    const work = findWork(item.id);
    if (!work) return;
    dragging.current = true;
    setMoved(false);
    setActive({ work, width: item.rect.current.initial?.width });
  }

  function handleEnd({ active: item, over }: DragEndEvent) {
    dragging.current = false;
    clickBlockedUntil.current = Date.now() + CLICK_AFTER_DRAG_MS;
    const work = active?.work ?? findWork(item.id);
    const to = over && isBoardStatus(over.id) ? over.id : null;
    const drops = Boolean(work && to && to !== work.status);
    // All of this runs in the same render as the end of the drag.
    setMoved(drops);
    setActive(null);
    if (work && to && drops) onMove(work, to);
  }

  function handleCancel() {
    dragging.current = false;
    clickBlockedUntil.current = Date.now() + CLICK_AFTER_DRAG_MS;
    setMoved(false);
    setActive(null);
  }

  const nameOf = (id: string | number) => {
    const work = findWork(id);
    return work ? `${work.service.name}, ${work.client.name ?? "a client you can't see"}` : "Work";
  };
  const columnOf = (id: string | number) =>
    isBoardStatus(id) ? SERVICE_CYCLE_STATUS_LABEL[id] : null;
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
      id="service-board"
      sensors={sensors}
      collisionDetection={collision}
      accessibility={{ announcements }}
      onDragStart={handleStart}
      onDragEnd={handleEnd}
      onDragCancel={handleCancel}
    >
      <div
        id={SERVICE_BOARD_REGION_ID}
        tabIndex={-1}
        role="group"
        aria-label="Service work board"
        aria-busy={board.isLoading}
        className={cn(
          "service-board-scroll relative flex outline-none gap-3 overflow-x-auto overflow-y-hidden p-3 md:min-h-0 md:flex-1 md:items-stretch lg:p-4",
          "max-md:items-start max-md:snap-x max-md:snap-proximity",
          active && "max-md:snap-none",
        )}
      >
        {board.hasData
          ? board.columns.map((column) => (
              <ServiceBoardColumn
                key={column.status}
                column={column}
                dragFromStatus={
                  active && isBoardStatus(active.work.status)
                    ? active.work.status
                    : null
                }
                dragEnabled
                activeId={active?.work.id ?? null}
                canDragWork={(work) =>
                  work.actions.move &&
                  work.status !== "SKIPPED" &&
                  !board.isMoving(work.id)
                }
                suppressClick={() => Date.now() < clickBlockedUntil.current}
                handlers={handlers}
                isFetching={board.isFetching}
                onShowMore={board.showMore}
              />
            ))
          : SERVICE_BOARD_STATUSES.map((status) => (
              <ServiceBoardColumnSkeleton key={status} status={status} />
            ))}
      </div>
      <DragOverlay dropAnimation={moved ? null : undefined}>
        {active ? (
          <ServiceBoardCardPreview work={active.work} width={active.width} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
