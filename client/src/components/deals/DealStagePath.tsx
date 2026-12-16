"use client";

import { Button } from "@/components/ui/button";
import { StageBadge } from "@/components/pipelines/StageBadge";
import { DEAL_LOST_REASON_LABEL } from "@/lib/deals";
import { cn } from "@/lib/utils";
import type { DealDetail, StageRef } from "@/types";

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

  return (
    <div className="min-w-0 border-t border-border/60 pt-4" aria-busy={busy}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-5">
        <ol
          aria-label="Deal stage"
          className="flex min-w-0 flex-1 gap-3 overflow-x-auto pb-1"
        >
          {open.map((stage, i) => {
            const current = deal.stage.id === stage.id;
            return (
              <li key={stage.id} className="min-w-28 flex-1 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  aria-current={current ? "step" : undefined}
                  disabled={!canMove || current}
                  onClick={() => onChange(stage)}
                  className={cn(
                    "flex min-h-11 w-full flex-col items-start justify-start gap-1.5 p-0 text-start text-sm whitespace-normal disabled:opacity-100",
                    current ? "font-semibold" : "font-normal text-muted-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 h-0.5 w-full shrink-0 rounded-full",
                      i <= active ? "bg-primary" : "bg-border",
                    )}
                  />
                  <span className="min-w-0 wrap-anywhere">{stage.name}</span>
                </Button>
              </li>
            );
          })}
          {won ? (
            <li className="min-w-36 flex-1 shrink-0">
              <Button
                type="button"
                variant="ghost"
                disabled
                aria-current={isWon ? "step" : undefined}
                className={cn(
                  "flex min-h-11 w-full flex-col items-start justify-start gap-1.5 p-0 text-start text-sm whitespace-normal disabled:opacity-100",
                  isWon ? "font-semibold" : "font-normal text-muted-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 h-0.5 w-full shrink-0 rounded-full",
                    isWon ? "bg-primary" : "bg-border",
                  )}
                />
                <span className="min-w-0 wrap-anywhere">{won.name}</span>
                {isWon ? null : (
                  <span className="text-xs font-normal">
                    Set when the first payment is recorded
                  </span>
                )}
              </Button>
            </li>
          ) : null}
        </ol>
        {deal.actions.edit && !isWon ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 self-start"
            disabled={busy || !lostStageExists}
            onClick={onLose}
          >
            {lost ? "Change reason" : "Mark as lost"}
          </Button>
        ) : null}
      </div>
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
