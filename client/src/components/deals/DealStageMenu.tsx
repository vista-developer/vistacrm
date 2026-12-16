"use client";

import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { STAGE_DOT } from "@/components/pipelines/StageBadge";
import { cn } from "@/lib/utils";
import type { StageRef } from "@/types";

/**
 * "Change stage" sub-menu for a deal's menu: the current stages in order. Won is shown but
 * disabled (a deal is won when its first payment is recorded). Choosing Lost opens the reason
 * dialog instead of saving; that is up to `onChange`. Render it inside `DropdownMenuContent`.
 */
export function DealStageMenu({
  stage,
  stages,
  onChange,
}: {
  stage: StageRef;
  stages: StageRef[];
  onChange: (next: StageRef) => void;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={stages.length === 0}>
        Change stage
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-60">
        <DropdownMenuRadioGroup
          value={stage.id}
          onValueChange={(value) => {
            const next = stages.find((s) => s.id === value);
            if (!next || next.id === stage.id || next.type === "WON") return;
            onChange(next);
          }}
        >
          {stages.map((s) => (
            <DropdownMenuRadioItem
              key={s.id}
              value={s.id}
              disabled={s.type === "WON"}
            >
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", STAGE_DOT[s.type])}
              />
              <span className="min-w-0 truncate">{s.name}</span>
              {s.type === "WON" ? (
                <span className="ms-auto text-xs text-muted-foreground">
                  After first payment
                </span>
              ) : null}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
