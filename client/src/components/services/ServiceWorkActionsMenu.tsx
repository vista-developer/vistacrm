"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { workTitle } from "@/components/services/service-work-text";
import {
  SERVICE_COLUMN_DOT,
  SERVICE_CYCLE_STATUSES,
  SERVICE_CYCLE_STATUS_LABEL,
} from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type {
  ServiceBoardStatus,
  ServiceCycleStatus,
  ServiceWorkCard,
} from "@/types";

/** Stable id of a card's menu button, so focus can return to it after the card moved. */
export function serviceActionsId(workId: string): string {
  return `service-actions-${workId}`;
}

/** What a piece of work's menu can ask for. Shared by the board card and the list. */
export type ServiceWorkHandlers = {
  onOpen: (work: ServiceWorkCard) => void;
  /** Done and Skipped open their dialogs; the others save at once. */
  onMove: (work: ServiceWorkCard, to: ServiceCycleStatus) => void;
  onReassign: (work: ServiceWorkCard) => void;
  onChangeDue: (work: ServiceWorkCard) => void;
  /** Opens "Ask the client for documents" for this work. */
  onAsk: (work: ServiceWorkCard) => void;
};

/** False when the person may do nothing to the work, so no menu is drawn. */
export function hasServiceWorkAction(work: ServiceWorkCard): boolean {
  return (
    work.actions.move ||
    work.actions.assign ||
    work.actions.changeDue ||
    work.actions.ask
  );
}

/**
 * "Actions for <service>" on a card: Open details, Move to (the keyboard and screen reader path
 * for dragging), Reassign, Change due date and Ask the client for documents, each only as
 * `actions` allows (the server works out `actions.ask`).
 */
export function ServiceWorkActionsMenu({
  work,
  onOpen,
  onMove,
  onReassign,
  onChangeDue,
  onAsk,
}: { work: ServiceWorkCard } & ServiceWorkHandlers) {
  const { actions } = work;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            id={serviceActionsId(work.id)}
            variant="ghost"
            size="icon-sm"
            className="max-md:size-11"
            aria-label={`Actions for ${workTitle(work)}`}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuItem
            className="max-md:min-h-11"
            onClick={() => onOpen(work)}
          >
            Open details
          </DropdownMenuItem>
          {actions.move ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="max-md:min-h-11">
                Move to
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-56">
                <DropdownMenuRadioGroup
                  value={work.status}
                  onValueChange={(value) => {
                    const next = SERVICE_CYCLE_STATUSES.find(
                      (s) => s === value,
                    );
                    if (next && next !== work.status) onMove(work, next);
                  }}
                >
                  {SERVICE_CYCLE_STATUSES.map((status) => (
                    <DropdownMenuRadioItem
                      key={status}
                      value={status}
                      className="max-md:min-h-11"
                    >
                      {status === "SKIPPED" ? null : (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            SERVICE_COLUMN_DOT[status as ServiceBoardStatus],
                          )}
                        />
                      )}
                      <span className="min-w-0 truncate">
                        {SERVICE_CYCLE_STATUS_LABEL[status]}
                      </span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}
          {actions.assign ? (
            <DropdownMenuItem
              className="max-md:min-h-11"
              onClick={() => onReassign(work)}
            >
              Reassign
            </DropdownMenuItem>
          ) : null}
          {actions.changeDue ? (
            <DropdownMenuItem
              className="max-md:min-h-11"
              onClick={() => onChangeDue(work)}
            >
              Change due date
            </DropdownMenuItem>
          ) : null}
          {actions.ask ? (
            <DropdownMenuItem
              className="max-md:min-h-11"
              onClick={() => onAsk(work)}
            >
              Ask the client for documents…
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
