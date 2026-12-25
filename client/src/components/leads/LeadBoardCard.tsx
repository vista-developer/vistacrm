"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { useDraggable } from "@dnd-kit/core";
import { Badge } from "@/components/ui/badge";
import { TagBadge } from "@/components/common/TagBadge";
import { FollowUpDateBadge } from "@/components/follow-ups/FollowUpDateBadge";
import { NeedsAssigningBadge } from "@/components/leads/NeedsAssigningBadge";
import {
  LeadActionsMenu,
  hasLeadAction,
  type LeadRowHandlers,
} from "@/components/leads/LeadActionsMenu";
import { cn } from "@/lib/utils";
import type { LeadListItem } from "@/types";

/** A card is quiet: one hairline ring on the column, no nested boxes. */
const CARD =
  "relative rounded-lg bg-card p-3 text-sm shadow-xs ring-1 ring-border/60";

function CardBody({
  lead,
  menu,
  link,
}: {
  lead: LeadListItem;
  menu: ReactNode;
  link: ReactNode;
}) {
  const extraTags = lead.tags.length - 2;
  const contact = lead.phone ?? lead.email;
  return (
    <>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          {link}
          {lead.companyName ? (
            <div
              title={lead.companyName}
              className="truncate text-xs text-muted-foreground"
            >
              {lead.companyName}
            </div>
          ) : null}
        </div>
        {menu}
      </div>
      {contact ? (
        <div
          title={contact}
          dir={lead.phone ? "ltr" : undefined}
          className="mt-1.5 truncate text-xs tabular-nums"
        >
          {contact}
        </div>
      ) : null}
      {lead.tags.length > 0 || lead.archivedAt || lead.needsAssigning ? (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {lead.archivedAt ? <Badge variant="outline">Archived</Badge> : null}
          {lead.needsAssigning ? <NeedsAssigningBadge /> : null}
          {lead.tags.slice(0, 2).map((tag) => (
            <TagBadge key={tag.id} tag={tag} className="max-w-28" />
          ))}
          {extraTags > 0 ? (
            <Badge variant="secondary">
              +{extraTags}
              <span className="sr-only"> more tags</span>
            </Badge>
          ) : null}
        </div>
      ) : null}
      {lead.nextFollowUpAt ? (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>Follow-up</span>
          <FollowUpDateBadge dueAt={lead.nextFollowUpAt} />
        </div>
      ) : null}
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span
          className="min-w-0 truncate"
          title={`${lead.source?.name ?? "No source"} · ${lead.owner.name}`}
        >
          {lead.source ? (
            <>
              <span className="sr-only">Source </span>
              {lead.source.name}
              <span aria-hidden="true"> · </span>
            </>
          ) : null}
          <span className="sr-only">Assigned to </span>
          {lead.owner.name}
          {lead.owner.isActive ? null : " (inactive)"}
        </span>
        <time
          dateTime={lead.createdAt}
          title={new Date(lead.createdAt).toLocaleString()}
          className="shrink-0"
        >
          {formatDistanceToNowStrict(new Date(lead.createdAt))}
        </time>
      </div>
    </>
  );
}

/** The card as it follows the pointer in the drag overlay: no link, no menu, nothing to tab to. */
export function LeadBoardCardPreview({
  lead,
  width,
}: {
  lead: LeadListItem;
  width?: number;
}) {
  return (
    <div
      style={{ width }}
      className={cn(CARD, "cursor-grabbing shadow-sm ring-ring/60")}
    >
      <CardBody
        lead={lead}
        menu={null}
        link={<div className="truncate font-medium">{lead.name}</div>}
      />
    </div>
  );
}

/**
 * One lead on the board. The name is the link and stretches over the whole card, so the card
 * opens the lead without an interactive element inside a link; the menu sits above it. Dragging
 * starts anywhere on the card (a mouse after a few pixels, a finger after a press and hold, so a
 * phone still scrolls and a click still opens the lead). The menu's "Change status" is the way
 * to move a card without dragging.
 */
export function LeadBoardCard({
  lead,
  draggable,
  isActive,
  suppressClick,
  handlers,
}: {
  lead: LeadListItem;
  draggable: boolean;
  /** This card is the one being dragged (its preview is in the overlay). */
  isActive: boolean;
  /** True right after a drag, so the click that ends it does not open the lead. */
  suppressClick: () => boolean;
  handlers: LeadRowHandlers;
}) {
  const { setNodeRef, listeners } = useDraggable({
    id: lead.id,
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
        "has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring",
        draggable &&
          "cursor-grab select-none [-webkit-touch-callout:none] hover:bg-muted/40",
        isActive && "opacity-40",
      )}
    >
      <CardBody
        lead={lead}
        link={
          <Link
            href={`/leads/${lead.id}`}
            draggable={false}
            title={lead.name}
            className="block truncate font-medium outline-none after:absolute after:inset-0 after:rounded-lg hover:underline hover:underline-offset-4"
          >
            {lead.name}
          </Link>
        }
        menu={
          hasLeadAction(lead) ? (
            // Stops mouse and touch presses (also from the menu's popup) from starting a drag.
            <div
              className="relative z-10 -me-1.5 -mt-1"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              <LeadActionsMenu lead={lead} {...handlers} />
            </div>
          ) : null
        }
      />
    </div>
  );
}
