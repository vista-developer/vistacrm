"use client";

import { useRef } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { FollowUpActionsMenu } from "@/components/follow-ups/FollowUpActionsMenu";
import { FollowUpDateBadge } from "@/components/follow-ups/FollowUpDateBadge";
import type { FollowUpHandlers } from "@/components/follow-ups/useFollowUpDialogs";
import { Checkbox } from "@/components/ui/checkbox";
import { entityHref } from "@/lib/activities";
import {
  FOLLOW_UP_ICON,
  FOLLOW_UP_RECORD_NOUN,
  followUpTitle,
} from "@/lib/follow-ups";
import { cn } from "@/lib/utils";
import type { FollowUpItem } from "@/types";

/**
 * One line of a record's follow-ups: tick, type icon, title, date badge and the menu. Only an open
 * follow-up the reader may change can be ticked; a finished one shows a ticked, muted box and a
 * waiting step of a plan an empty, disabled one. The assignee's name shows only when it is not the
 * record's owner, and "on the deal ..." only when the follow-up belongs to another record.
 */
export function FollowUpRow({
  item,
  handlers,
  recordId,
  ownerId,
}: {
  item: FollowUpItem;
  handlers: FollowUpHandlers;
  /** The record whose card this is. */
  recordId: string;
  /** Its owner. */
  ownerId: string;
}) {
  const tick = useRef<HTMLSpanElement>(null);
  const title = followUpTitle(item);
  const done = item.status === "DONE";
  const muted = item.status !== "OPEN";
  const tickable = item.status === "OPEN" && item.actions.edit;
  const elsewhere = item.record && item.record.id !== recordId ? item.record : null;
  const person =
    item.assignee.id !== ownerId
      ? `${item.assignee.name}${item.assignee.isActive ? "" : " (inactive)"}`
      : null;
  return (
    <li className="flex items-start gap-2.5 py-2.5">
      <Checkbox
        ref={tick}
        className="mt-0.5"
        checked={done}
        disabled={!tickable}
        aria-label={`${done ? "Finished" : "Finish"}: ${title}`}
        onCheckedChange={() => handlers.finish(item, tick.current)}
      />
      <HugeiconsIcon
        icon={FOLLOW_UP_ICON[item.type]}
        strokeWidth={2}
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span
            title={title}
            className={cn(
              "min-w-0 truncate text-sm font-medium",
              muted && "text-muted-foreground",
            )}
          >
            {title}
          </span>
          <FollowUpDateBadge
            dueAt={item.dueAt}
            allDay={item.allDay}
            status={item.status}
            closedAt={item.closedAt}
            className="shrink-0"
          />
        </div>
        {person || elsewhere ? (
          <p className="text-xs text-muted-foreground wrap-anywhere">
            {person}
            {person && elsewhere ? " · " : null}
            {elsewhere ? (
              <>
                on the {FOLLOW_UP_RECORD_NOUN[elsewhere.entity]}{" "}
                <Link
                  href={entityHref(elsewhere.entity, elsewhere.id)}
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  {elsewhere.name}
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className="-me-1.5 -my-1 shrink-0">
        <FollowUpActionsMenu item={item} handlers={handlers} />
      </div>
    </li>
  );
}
