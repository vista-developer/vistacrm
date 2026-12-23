"use client";

import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Note01Icon } from "@hugeicons/core-free-icons";
import { useDraggable } from "@dnd-kit/core";
import { ServiceAssignee } from "@/components/services/ServiceAssignee";
import { ServiceDueBadge } from "@/components/services/ServiceDueBadge";
import {
  ServiceWorkActionsMenu,
  hasServiceWorkAction,
  type ServiceWorkHandlers,
} from "@/components/services/ServiceWorkActionsMenu";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { shortDay } from "@/lib/company-time";
import {
  NO_CLIENT_ACCESS,
  servicePeriodLabel,
} from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type { ServiceWorkCard } from "@/types";

/** A card is quiet: one hairline ring on the column, no nested boxes. */
const CARD =
  "relative rounded-lg bg-card p-3 text-sm shadow-xs ring-1 ring-border/60";

function CardBody({
  work,
  menu,
  link,
}: {
  work: ServiceWorkCard;
  menu: ReactNode;
  link: ReactNode;
}) {
  const clientName = work.client.name ?? NO_CLIENT_ACCESS;
  const today = useCompanyToday();
  return (
    <>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          {link}
          <div className="truncate text-xs text-muted-foreground">
            {servicePeriodLabel(work.periodStart, work.periodEnd)}
          </div>
          <div
            title={clientName}
            className={cn(
              "truncate text-xs text-muted-foreground",
              work.client.name === null && "italic",
            )}
          >
            {clientName}
          </div>
        </div>
        {menu}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <ServiceDueBadge
          dueDate={work.dueDate}
          overdue={work.overdue}
          status={work.status}
        />
        {work.hasNote ? (
          <span className="text-muted-foreground">
            <HugeiconsIcon
              icon={Note01Icon}
              strokeWidth={2}
              aria-hidden
              className="size-3.5"
            />
            <span className="sr-only">Has a note</span>
          </span>
        ) : null}
      </div>
      <div className="mt-2">
        <ServiceAssignee person={work.assignee} />
      </div>
      {work.serviceStatus === "PAUSED" || work.serviceStatus === "ENDED" ? (
        <div className="mt-1.5 text-xs text-muted-foreground">
          {work.serviceStatus === "PAUSED" ? "Service paused" : "Service ended"}
        </div>
      ) : null}
      {work.status === "WAITING_DOCUMENTS" ? (
        <div className="mt-1.5 text-xs text-muted-foreground">
          {work.documentsAskedOn
            ? `Asked ${shortDay(work.documentsAskedOn, today)}`
            : "Not asked yet"}
        </div>
      ) : null}
    </>
  );
}

/** The card as it follows the pointer in the drag overlay: no button, no menu, nothing to tab to. */
export function ServiceBoardCardPreview({
  work,
  width,
}: {
  work: ServiceWorkCard;
  width?: number;
}) {
  return (
    <div
      style={{ width }}
      className={cn(CARD, "cursor-grabbing shadow-sm ring-ring/60")}
    >
      <CardBody
        work={work}
        menu={null}
        link={<div className="truncate font-medium">{work.service.name}</div>}
      />
    </div>
  );
}

/**
 * One piece of work on the board. The service name is a button that stretches over the whole card,
 * so the card opens the side sheet without an interactive element inside another; the menu sits
 * above it. Dragging starts anywhere on the card (a mouse after a few pixels, a finger after a press
 * and hold, so a phone still scrolls and a tap still opens the work). The menu's "Move to" is the
 * way to move a card without dragging.
 */
export function ServiceBoardCard({
  work,
  draggable,
  isActive,
  suppressClick,
  handlers,
}: {
  work: ServiceWorkCard;
  draggable: boolean;
  /** This card is the one being dragged (its preview is in the overlay). */
  isActive: boolean;
  /** True right after a drag, so the click that ends it does not open the work. */
  suppressClick: () => boolean;
  handlers: ServiceWorkHandlers;
}) {
  const { setNodeRef, listeners } = useDraggable({
    id: work.id,
    disabled: !draggable,
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      onClickCapture={(event) => {
        if (suppressClick()) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      className={cn(
        CARD,
        "has-[button[data-card-open]:focus-visible]:ring-2 has-[button[data-card-open]:focus-visible]:ring-ring",
        draggable &&
          "cursor-grab select-none [-webkit-touch-callout:none] hover:bg-muted/40",
        isActive && "opacity-40",
      )}
    >
      <CardBody
        work={work}
        link={
          <button
            type="button"
            data-card-open
            title={work.service.name}
            className="block max-w-full truncate text-start font-medium outline-none after:absolute after:inset-0 after:rounded-lg hover:underline hover:underline-offset-4"
            onClick={() => handlers.onOpen(work)}
          >
            {work.service.name}
          </button>
        }
        menu={
          hasServiceWorkAction(work) ? (
            // Stops mouse and touch presses (also from the menu's popup) from starting a drag.
            <div
              className="relative z-10 -me-1.5 -mt-1"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              <ServiceWorkActionsMenu work={work} {...handlers} />
            </div>
          ) : null
        }
      />
    </div>
  );
}
