"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DealStageMenu } from "@/components/deals/DealStageMenu";
import type { DealListItem, StageRef } from "@/types";

/** Stable id of a deal's menu button, so focus can return to it after the card moved. */
export function dealActionsId(dealId: string): string {
  return `deal-actions-${dealId}`;
}

/** What a deal's row menu can ask for. Shared by the table row and the board card. */
export type DealRowHandlers = {
  /** The current stages in order, for "Change stage". */
  stages: StageRef[];
  onEdit: (deal: DealListItem) => void;
  onReassign: (deal: DealListItem) => void;
  onArchive: (deal: DealListItem) => void;
  onUnarchive: (deal: DealListItem) => void;
  /** Absent: the menu has no "Change stage" (company tab). Choosing Lost opens the reason dialog. */
  onChangeStage?: (deal: DealListItem, stage: StageRef) => void;
};

/** False when the person may do nothing with the deal, so no menu is drawn. */
export function hasDealAction(deal: DealListItem): boolean {
  const { actions } = deal;
  return (
    actions.edit || actions.reassign || actions.archive || actions.unarchive
  );
}

/** The "Actions for <title>" menu of a deal, in the table row and on the board card. */
export function DealActionsMenu({
  deal,
  stages,
  onEdit,
  onReassign,
  onArchive,
  onUnarchive,
  onChangeStage,
}: { deal: DealListItem } & DealRowHandlers) {
  const { actions } = deal;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            id={dealActionsId(deal.id)}
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${deal.title}`}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          {actions.edit ? (
            <DropdownMenuItem onClick={() => onEdit(deal)}>
              Edit
            </DropdownMenuItem>
          ) : null}
          {actions.move && onChangeStage ? (
            <DealStageMenu
              stage={deal.stage}
              stages={stages}
              onChange={(next) => onChangeStage(deal, next)}
            />
          ) : null}
          {actions.edit &&
          onChangeStage &&
          deal.stage.type === "LOST" &&
          !deal.archivedAt ? (
            <DropdownMenuItem onClick={() => onChangeStage(deal, deal.stage)}>
              Change reason
            </DropdownMenuItem>
          ) : null}
          {actions.reassign ? (
            <DropdownMenuItem onClick={() => onReassign(deal)}>
              Reassign
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
        {actions.archive || actions.unarchive ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {actions.archive ? (
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onArchive(deal)}
                >
                  Archive
                </DropdownMenuItem>
              ) : null}
              {actions.unarchive ? (
                <DropdownMenuItem onClick={() => onUnarchive(deal)}>
                  Unarchive
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
