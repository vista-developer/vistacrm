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
import "./lead-board.css";
import { LeadBoardCardPreview } from "@/components/leads/LeadBoardCard";
import { LeadBoardColumn } from "@/components/leads/LeadBoardColumn";
import type { LeadRowHandlers } from "@/components/leads/LeadActionsMenu";
import type { LeadBoardData } from "@/hooks/useLeadBoard";
import { LEAD_BOARD_STATUSES } from "@/hooks/useLeadBoard";
import { LEAD_STATUS_LABEL } from "@/lib/leads";
import { cn } from "@/lib/utils";
import type { LeadListItem, LeadStatus } from "@/types";

/**
 * Only the column under the pointer counts. Converted is a disabled drop target, so over it (or
 * outside the board) nothing is hit and the card flies back, instead of landing in a neighbour.
 */
const collision: CollisionDetection = pointerWithin;

/** The board region, where focus goes if a moved card is no longer on the board. */
export const LEAD_BOARD_REGION_ID = "lead-board-region";

/** A click this soon after a drag ended is the end of the drag, not a click on the card. */
const CLICK_AFTER_DRAG_MS = 300;

function isStatus(id: string | number): id is LeadStatus {
  return LEAD_BOARD_STATUSES.some((s) => s === id);
}

/**
 * The leads board. It draws the columns and handles dragging; the page owns the data, the dialogs
 * and what a move does (`onMove`). Mouse drags start after a few pixels, touch after a press and
 * hold. Keyboard and screen reader users move a card with "Change status" in its menu.
 *
 * Learn from it for the Deals board: one `DndContext`, a `DragOverlay` so the dragged card is
 * not clipped by the scrolling columns, and a pending move held outside the drag library.
 */
export function LeadBoard({
  board,
  dragEnabled,
  onMove,
  handlers,
}: {
  board: LeadBoardData;
  /** False in the archived view. */
  dragEnabled: boolean;
  /** A card was dropped on another column (or chosen in a menu). Must start the move synchronously. */
  onMove: (lead: LeadListItem, to: LeadStatus) => void;
  handlers: LeadRowHandlers;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
  );
  const [active, setActive] = useState<{
    lead: LeadListItem;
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

  const findLead = (id: string | number): LeadListItem | undefined => {
    for (const status of LEAD_BOARD_STATUSES) {
      const lead = board.columns[status].items.find((i) => i.id === id);
      if (lead) return lead;
    }
    return undefined;
  };

  function handleStart({ active: item }: DragStartEvent) {
    const lead = findLead(item.id);
    if (!lead) return;
    dragging.current = true;
    setMoved(false);
    setActive({ lead, width: item.rect.current.initial?.width });
  }

  function handleEnd({ active: item, over }: DragEndEvent) {
    dragging.current = false;
    clickBlockedUntil.current = Date.now() + CLICK_AFTER_DRAG_MS;
    const lead = active?.lead ?? findLead(item.id);
    const to = over && isStatus(over.id) ? over.id : null;
    const drops = Boolean(lead && to && to !== lead.status);
    // All of this runs in the same render as the end of the drag.
    setMoved(drops);
    setActive(null);
    if (lead && to && drops) onMove(lead, to);
  }

  function handleCancel() {
    dragging.current = false;
    clickBlockedUntil.current = Date.now() + CLICK_AFTER_DRAG_MS;
    setMoved(false);
    setActive(null);
  }

  const nameOf = (id: string | number) => findLead(id)?.name ?? "Lead";
  const columnOf = (id: string | number) =>
    isStatus(id) ? LEAD_STATUS_LABEL[id] : null;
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

  const shown = LEAD_BOARD_STATUSES.filter((s) => board.columns[s].shown);

  return (
    <DndContext
      key={epoch}
      id="lead-board"
      sensors={sensors}
      collisionDetection={collision}
      accessibility={{ announcements }}
      onDragStart={handleStart}
      onDragEnd={handleEnd}
      onDragCancel={handleCancel}
    >
      <div
        id={LEAD_BOARD_REGION_ID}
        tabIndex={-1}
        role="group"
        aria-label="Leads board"
        className={cn(
          "lead-board-scroll relative flex outline-none gap-3 overflow-x-auto overflow-y-hidden p-3 md:min-h-0 md:flex-1 md:items-stretch lg:p-4",
          "max-md:items-start max-md:snap-x max-md:snap-proximity",
          active && "max-md:snap-none",
        )}
      >
        {shown.map((status) => (
          <LeadBoardColumn
            key={status}
            column={board.columns[status]}
            dropEnabled={dragEnabled}
            dragFrom={active?.lead.status ?? null}
            dragEnabled={dragEnabled}
            activeId={active?.lead.id ?? null}
            canDragLead={(lead) =>
              lead.actions.edit &&
              lead.status !== "CONVERTED" &&
              !lead.archivedAt &&
              !board.isMoving(lead.id)
            }
            suppressClick={() => Date.now() < clickBlockedUntil.current}
            handlers={handlers}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={moved ? null : undefined}>
        {active ? (
          <LeadBoardCardPreview lead={active.lead} width={active.width} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
