"use client";

import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { LEAD_STATUS_DOT } from "@/components/leads/LeadStatusBadge";
import { cn } from "@/lib/utils";
import {
  isLeadClosed,
  LEAD_SETTABLE_STATUSES,
  LEAD_STATUS_LABEL,
  type LeadClosedStatus,
  type LeadPathStatus,
} from "@/lib/leads";
import type { LeadStatus } from "@/types";

/**
 * "Status" sub-menu for a lead's row menu: the statuses a person can set. Choosing
 * Unqualified or Junk opens the reason dialog instead of saving. Render it inside `DropdownMenuContent`.
 */
export function LeadStatusMenu({
  status,
  onChange,
  onUnqualify,
}: {
  status: LeadStatus;
  onChange: (next: LeadPathStatus) => void;
  onUnqualify: (to: LeadClosedStatus) => void;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>Change status</DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-56">
        <DropdownMenuRadioGroup
          value={status}
          onValueChange={(value) => {
            const next = LEAD_SETTABLE_STATUSES.find((s) => s === value);
            if (!next || next === status) return;
            if (isLeadClosed(next)) onUnqualify(next);
            else onChange(next);
          }}
        >
          {LEAD_SETTABLE_STATUSES.map((s) => (
            <DropdownMenuRadioItem key={s} value={s}>
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  LEAD_STATUS_DOT[s],
                )}
              />
              {LEAD_STATUS_LABEL[s]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
