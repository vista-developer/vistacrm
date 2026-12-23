"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { useDraggable } from "@dnd-kit/core";
import { Badge } from "@/components/ui/badge";
import { MoneyValue } from "@/components/common/MoneyValue";
import { DealCatalogName } from "@/components/deals/DealCatalogName";
import { TagBadge } from "@/components/common/TagBadge";
import {
  DealActionsMenu,
  hasDealAction,
  type DealRowHandlers,
} from "@/components/deals/DealActionsMenu";
import {
  DEAL_LOST_REASON_LABEL,
  NO_COMPANY_ACCESS,
  formatDay,
  isOverdue,
} from "@/lib/deals";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { cn } from "@/lib/utils";
import type { DealListItem } from "@/types";

/** A card is quiet: one hairline ring on the column, no nested boxes. */
const CARD =
  "relative rounded-lg bg-card p-3 text-sm shadow-xs ring-1 ring-border/60";

/** The close date with "Overdue" in words and an icon, or the reason in the Lost column. */
function WhenLine({ deal }: { deal: DealListItem }) {
  const today = useCompanyToday();
  if (deal.stage.type === "LOST") {
    return deal.lostReason ? (
      <div className="mt-1 truncate text-xs text-muted-foreground">
        <span className="sr-only">Reason </span>
        {DEAL_LOST_REASON_LABEL[deal.lostReason]}
      </div>
    ) : null;
  }
  if (!deal.expectedCloseDate) return null;
  const overdue = isOverdue(
    deal.expectedCloseDate,
    deal.stage.type,
    Boolean(deal.archivedAt),
    today,
  );
  return (
    <div
      className={cn(
        "mt-1 flex items-center gap-1 text-xs",
        overdue ? "font-medium text-destructive" : "text-muted-foreground",
      )}
    >
      {overdue ? (
        <HugeiconsIcon
          icon={Alert02Icon}
          strokeWidth={2}
          aria-hidden
          className="size-3.5 shrink-0"
        />
      ) : null}
      <span className="truncate">
        {overdue ? "Overdue · " : "Due "}
        <time dateTime={deal.expectedCloseDate}>
          {formatDay(deal.expectedCloseDate)}
        </time>
      </span>
    </div>
  );
}

function CardBody({
  deal,
  menu,
  link,
}: {
  deal: DealListItem;
  menu: ReactNode;
  link: ReactNode;
}) {
  const extraTags = deal.tags.length - 2;
  return (
    <>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          {link}
          <div
            title={deal.account?.name ?? NO_COMPANY_ACCESS}
            className={cn(
              "truncate text-xs",
              deal.account ? "text-muted-foreground" : "italic text-muted-foreground",
            )}
          >
            {deal.account?.name ?? NO_COMPANY_ACCESS}
            {deal.account?.archived ? " (archived)" : null}
          </div>
          <DealCatalogName item={deal.catalogItem} />
        </div>
        {menu}
      </div>
      <div className="mt-1.5 font-medium">
        <MoneyValue
          amount={deal.amount}
          currency={deal.currency}
          interval={deal.billingInterval}
          vatMode={deal.amount === null ? undefined : deal.vatMode}
          empty="No value yet"
          className={deal.amount === null ? "text-xs font-normal" : undefined}
        />
      </div>
      <WhenLine deal={deal} />
      {deal.tags.length > 0 || deal.archivedAt ? (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {deal.archivedAt ? <Badge variant="outline">Archived</Badge> : null}
          {deal.tags.slice(0, 2).map((tag) => (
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
      <div
        className="mt-2 truncate text-xs text-muted-foreground"
        title={deal.owner.name}
      >
        <span className="sr-only">Assigned to </span>
        {deal.owner.name}
        {deal.owner.isActive ? null : " (inactive)"}
      </div>
    </>
  );
}

/** The card as it follows the pointer in the drag overlay: no link, no menu, nothing to tab to. */
export function DealBoardCardPreview({
  deal,
  width,
}: {
  deal: DealListItem;
  width?: number;
}) {
  return (
    <div
      style={{ width }}
      className={cn(CARD, "cursor-grabbing shadow-sm ring-ring/60")}
    >
      <CardBody
        deal={deal}
        menu={null}
        link={<div className="truncate font-medium">{deal.title}</div>}
      />
    </div>
  );
}

/**
 * One deal on the board. The title is the link and stretches over the whole card, so the card
 * opens the deal without an interactive element inside a link; the menu sits above it. Dragging
 * starts anywhere on the card (a mouse after a few pixels, a finger after a press and hold, so a
 * phone still scrolls and a click still opens the deal). The menu's "Change stage" is the way to
 * move a card without dragging.
 */
export function DealBoardCard({
  deal,
  draggable,
  isActive,
  suppressClick,
  handlers,
}: {
  deal: DealListItem;
  draggable: boolean;
  /** This card is the one being dragged (its preview is in the overlay). */
  isActive: boolean;
  /** True right after a drag, so the click that ends it does not open the deal. */
  suppressClick: () => boolean;
  handlers: DealRowHandlers;
}) {
  const { setNodeRef, listeners } = useDraggable({
    id: deal.id,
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
        deal={deal}
        link={
          <Link
            href={`/deals/${deal.id}`}
            draggable={false}
            title={deal.title}
            className="block truncate font-medium outline-none after:absolute after:inset-0 after:rounded-lg hover:underline hover:underline-offset-4"
          >
            {deal.title}
          </Link>
        }
        menu={
          hasDealAction(deal) ? (
            // Stops mouse and touch presses (also from the menu's popup) from starting a drag.
            <div
              className="relative z-10 -me-1.5 -mt-1"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              <DealActionsMenu deal={deal} {...handlers} />
            </div>
          ) : null
        }
      />
    </div>
  );
}
