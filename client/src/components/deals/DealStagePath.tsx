"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { CancelCircleIcon } from "@hugeicons/core-free-icons";
import { StepPath, type PathStep } from "@/components/common/StepPath";
import {
  STAGE_ICON,
  StageBadge,
} from "@/components/pipelines/StageBadge";
import { Button } from "@/components/ui/button";
import { DEAL_LOST_REASON_LABEL } from "@/lib/deals";
import type { DealDetail, StageRef } from "@/types";

const WON_NOTE = "Set when the first payment is recorded";

/**
 * The deal's stages as steps in order. A click moves the deal; Won is the last step and is
 * disabled (a deal is won when its first payment is recorded). "Mark as lost" stands beside the
 * path. A lost deal shows its reason and says how to reopen it. Many stages scroll sideways inside
 * the path, never the page.
 */
export function DealStagePath({
  deal,
  stages,
  busy,
  onChange,
  onLose,
}: {
  deal: DealDetail;
  stages: StageRef[];
  busy: boolean;
  onChange: (stage: StageRef) => void;
  onLose: () => void;
}) {
  const open = stages.filter((s) => s.type === "OPEN");
  const won = stages.find((s) => s.type === "WON");
  const lost = deal.stage.type === "LOST";
  const lostStageExists = stages.some((s) => s.type === "LOST");
  const isWon = deal.stage.type === "WON";
  const active = isWon
    ? open.length
    : open.findIndex((s) => s.id === deal.stage.id);
  const canMove = deal.actions.move && !busy;
  // A lost deal has reached no step (active is -1).
  const steps: PathStep[] = [
    ...open.map(
      (stage, i): PathStep => ({
        key: stage.id,
        label: stage.name,
        state: i < active ? "passed" : i === active ? "current" : "ahead",
        icon: STAGE_ICON.OPEN,
        disabled: !canMove || deal.stage.id === stage.id,
        onClick: () => onChange(stage),
      }),
    ),
    ...(won
      ? [
          {
            key: won.id,
            label: won.name,
            state: isWon ? "current" : "ahead",
            icon: STAGE_ICON.WON,
            disabled: true,
            onClick: () => undefined,
            note: isWon ? undefined : WON_NOTE,
          } satisfies PathStep,
        ]
      : []),
  ];

  return (
    <div className="min-w-0" aria-busy={busy}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <StepPath ariaLabel="Deal stage" layout="scroll" steps={steps} />
        {deal.actions.edit && !isWon ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 self-start sm:self-center"
            disabled={busy || !lostStageExists}
            onClick={onLose}
          >
            <HugeiconsIcon
              icon={CancelCircleIcon}
              strokeWidth={2}
              aria-hidden
              className="text-destructive"
              data-icon="inline-start"
            />
            {lost ? "Change reason" : "Mark as lost"}
          </Button>
        ) : null}
      </div>
      {won && !isWon ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {won.name}: {WON_NOTE.charAt(0).toLowerCase() + WON_NOTE.slice(1)}
        </p>
      ) : null}
      {lost ? (
        <div className="mt-3 text-sm">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            <StageBadge name={deal.stage.name} type="LOST" />
            {deal.lostReason ? DEAL_LOST_REASON_LABEL[deal.lostReason] : null}
          </p>
          {deal.lostNote ? (
            <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-muted-foreground">
              {deal.lostNote}
            </p>
          ) : null}
          {deal.actions.move ? (
            <p className="mt-1 text-muted-foreground">
              Choose a stage to reopen this deal.
            </p>
          ) : null}
        </div>
      ) : null}
      <span className="sr-only" role="status">
        {busy ? "Saving stage" : `Stage: ${deal.stage.name}`}
      </span>
    </div>
  );
}
