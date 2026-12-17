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
import { LeadStatusMenu } from "@/components/leads/LeadStatusMenu";
import { usePermission } from "@/hooks/usePermission";
import type { SettableLeadStatus } from "@/hooks/useChangeLeadStatus";
import type { LeadClosedStatus } from "@/lib/leads";
import type { LeadListItem } from "@/types";

/** Stable id of a lead's menu button, so focus can return to it after the card moved. */
export function leadActionsId(leadId: string): string {
  return `lead-actions-${leadId}`;
}

/** What a lead's row menu can ask for. Shared by the table row and the board card. */
export type LeadRowHandlers = {
  onEdit: (lead: LeadListItem) => void;
  /** `trigger` is the menu button, so focus can go back to it when the dialog closes. */
  onAddFollowUp: (lead: LeadListItem, trigger: HTMLElement | null) => void;
  onReassign: (lead: LeadListItem) => void;
  onArchive: (lead: LeadListItem) => void;
  onUnarchive: (lead: LeadListItem) => void;
  onChangeStatus: (lead: LeadListItem, next: SettableLeadStatus) => void;
  /** Unqualified or Junk: asks for the reason first. */
  onUnqualify: (lead: LeadListItem, to: LeadClosedStatus) => void;
};

/** False when the person may do nothing with the lead, so no menu is drawn. */
export function hasLeadAction(lead: LeadListItem): boolean {
  const { actions } = lead;
  return (
    actions.edit || actions.reassign || actions.archive || actions.unarchive
  );
}

/** The "Actions for <name>" menu of a lead, in the table row and on the board card. */
export function LeadActionsMenu({
  lead,
  onEdit,
  onAddFollowUp,
  onReassign,
  onArchive,
  onUnarchive,
  onChangeStatus,
  onUnqualify,
}: { lead: LeadListItem } & LeadRowHandlers) {
  const { actions } = lead;
  const canAddFollowUp = usePermission("TASKS", "create") && actions.edit;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            id={leadActionsId(lead.id)}
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${lead.name}`}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          {actions.edit ? (
            <DropdownMenuItem onClick={() => onEdit(lead)}>
              Edit
            </DropdownMenuItem>
          ) : null}
          {canAddFollowUp ? (
            <DropdownMenuItem
              onClick={() =>
                onAddFollowUp(lead, document.getElementById(leadActionsId(lead.id)))
              }
            >
              Add follow-up
            </DropdownMenuItem>
          ) : null}
          {actions.edit ? (
            <LeadStatusMenu
              status={lead.status}
              onChange={(next) => onChangeStatus(lead, next)}
              onUnqualify={(to) => onUnqualify(lead, to)}
            />
          ) : null}
          {actions.reassign ? (
            <DropdownMenuItem onClick={() => onReassign(lead)}>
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
                  onClick={() => onArchive(lead)}
                >
                  Archive
                </DropdownMenuItem>
              ) : null}
              {actions.unarchive ? (
                <DropdownMenuItem onClick={() => onUnarchive(lead)}>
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
