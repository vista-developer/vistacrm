"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { CancelCircleIcon, SpamIcon } from "@hugeicons/core-free-icons";
import { StepPath, type PathStep } from "@/components/common/StepPath";
import {
  LEAD_STATUS_ICON,
  LeadStatusBadge,
} from "@/components/leads/LeadStatusBadge";
import { Button } from "@/components/ui/button";
import {
  isLeadClosed,
  LEAD_PATH_STATUSES,
  LEAD_STATUS_LABEL,
  LEAD_UNQUALIFIED_REASON_LABEL,
  type LeadClosedStatus,
  type LeadPathStatus,
} from "@/lib/leads";
import type { LeadDetail } from "@/types";

export function LeadStatusPath({
  lead,
  busy,
  hint,
  onChange,
  onUnqualify,
}: {
  lead: LeadDetail;
  busy: boolean;
  hint: string;
  onChange: (status: LeadPathStatus) => void;
  /** Asks for the reason; for the current status it changes the reason. */
  onUnqualify: (to: LeadClosedStatus) => void;
}) {
  const active = LEAD_PATH_STATUSES.findIndex(
    (status) => status === lead.status,
  );
  const steps: PathStep[] = LEAD_PATH_STATUSES.map((status, i) => ({
    key: status,
    label: LEAD_STATUS_LABEL[status],
    // An unqualified or junk lead has reached no step (active is -1).
    state: i < active ? "passed" : i === active ? "current" : "ahead",
    icon: LEAD_STATUS_ICON[status],
    disabled: busy || !lead.actions.edit,
    onClick: () => onChange(status),
  }));
  return (
    <div className="min-w-0" aria-busy={busy}>
      {lead.status === "CONVERTED" ? (
        <LeadStatusBadge status="CONVERTED" />
      ) : (
        <>
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <StepPath
              ariaLabel="Lead status"
              layout="grid"
              steps={steps}
            />
            {lead.actions.edit && (
              <div className="flex shrink-0 flex-wrap gap-2">
                {(["UNQUALIFIED", "JUNK"] as const).map((to) => (
                  <Button
                    key={to}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => onUnqualify(to)}
                  >
                    <HugeiconsIcon
                      icon={to === "JUNK" ? SpamIcon : CancelCircleIcon}
                      strokeWidth={2}
                      aria-hidden
                      className={
                        to === "JUNK"
                          ? "text-muted-foreground"
                          : "text-destructive"
                      }
                      data-icon="inline-start"
                    />
                    {lead.status === to
                      ? "Change reason"
                      : LEAD_STATUS_LABEL[to]}
                  </Button>
                ))}
              </div>
            )}
          </div>
          {isLeadClosed(lead.status) && (
            <div className="mt-3 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                <LeadStatusBadge status={lead.status} />
                {lead.unqualifiedReason
                  ? LEAD_UNQUALIFIED_REASON_LABEL[lead.unqualifiedReason]
                  : null}
              </p>
              {lead.unqualifiedNote && (
                <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                  {lead.unqualifiedNote}
                </p>
              )}
            </div>
          )}
        </>
      )}
      {hint && <p className="mt-2 text-sm text-muted-foreground">{hint}</p>}
      <span className="sr-only" role="status">
        {busy ? "Saving status" : `Status: ${LEAD_STATUS_LABEL[lead.status]}`}
      </span>
    </div>
  );
}
