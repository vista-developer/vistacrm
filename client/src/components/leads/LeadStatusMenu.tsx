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
import { LEAD_SETTABLE_STATUSES, LEAD_STATUS_LABEL } from "@/lib/leads";
import type { LeadStatus } from "@/types";

/**
 * "Status" sub-menu for a lead's row menu: the five statuses a person can set. Choosing
 * Unqualified opens the reason dialog instead of saving. Render it inside `DropdownMenuContent`.
 */
export function LeadStatusMenu({
  status,
  onChange,
  onUnqualify,
}: {
  status: LeadStatus;
  onChange: (next: (typeof LEAD_SETTABLE_STATUSES)[number]) => void;
  onUnqualify: () => void;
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
            if (next === "UNQUALIFIED") onUnqualify();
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
