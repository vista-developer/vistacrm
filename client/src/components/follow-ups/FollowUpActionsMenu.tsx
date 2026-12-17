"use client";

import { useRef } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import type { FollowUpHandlers } from "@/components/follow-ups/useFollowUpDialogs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { followUpTitle } from "@/lib/follow-ups";
import type { FollowUpItem } from "@/types";

/** What the menu offers for a follow-up, from the server's `actions` and its status. */
export function followUpMenuActions(item: FollowUpItem) {
  const open = item.status === "OPEN";
  return {
    edit: item.actions.edit && open,
    cancel: item.actions.edit && open,
    reopen: item.actions.reopen,
    remove: item.actions.delete,
  };
}

/** Edit, Cancel, Reopen and Delete, each only when the server allows it. Nothing when none is. */
export function FollowUpActionsMenu({
  item,
  handlers,
}: {
  item: FollowUpItem;
  handlers: FollowUpHandlers;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const can = followUpMenuActions(item);
  if (!can.edit && !can.cancel && !can.reopen && !can.remove) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            ref={trigger}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${followUpTitle(item)}`}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {can.edit ? (
          <DropdownMenuItem onClick={() => handlers.edit(item, trigger.current)}>
            Edit
          </DropdownMenuItem>
        ) : null}
        {can.cancel ? (
          <DropdownMenuItem onClick={() => void handlers.cancel(item)}>
            Cancel follow-up
          </DropdownMenuItem>
        ) : null}
        {can.reopen ? (
          <DropdownMenuItem onClick={() => void handlers.reopen(item)}>
            Reopen
          </DropdownMenuItem>
        ) : null}
        {can.remove ? (
          <>
            {can.edit || can.cancel || can.reopen ? (
              <DropdownMenuSeparator />
            ) : null}
            <DropdownMenuItem
              variant="destructive"
              onClick={() => handlers.remove(item, trigger.current)}
            >
              Delete
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
