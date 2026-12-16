"use client";

import { LeadStatusBadge } from "@/components/leads/LeadStatusBadge";
import { Button } from "@/components/ui/button";
import {
  LEAD_PATH_STATUSES,
  LEAD_STATUS_LABEL,
  LEAD_UNQUALIFIED_REASON_LABEL,
  type LeadPathStatus,
} from "@/lib/leads";
import { cn } from "@/lib/utils";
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
  onUnqualify: () => void;
}) {
  const active = LEAD_PATH_STATUSES.findIndex(
    (status) => status === lead.status,
  );
  const unqualified = lead.status === "UNQUALIFIED";
  return (
    <div className="min-w-0 border-t border-border/60 pt-4" aria-busy={busy}>
      {lead.status === "CONVERTED" ? (
        <LeadStatusBadge status="CONVERTED" />
      ) : (
        <>
          <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-5">
            <ol
              aria-label="Lead status"
              className="grid w-full min-w-0 flex-1 grid-cols-4 gap-2 sm:gap-3"
            >
              {LEAD_PATH_STATUSES.map((status, i) => (
                <li key={status} className="min-w-0">
                  <Button
                    type="button"
                    variant="ghost"
                    aria-current={lead.status === status ? "step" : undefined}
                    disabled={busy || !lead.actions.edit}
                    onClick={() => onChange(status)}
                    className={cn(
                      "flex min-h-11 w-full flex-col items-start justify-start gap-1.5 p-0 text-start text-xs whitespace-normal sm:text-sm disabled:opacity-100",
                      lead.status === status
                        ? "font-semibold"
                        : "font-normal text-muted-foreground",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 h-0.5 w-full shrink-0 rounded-full",
                        i <= active ? "bg-primary" : "bg-border",
                      )}
                    />
                    <span className="min-w-0 wrap-anywhere">
                      {LEAD_STATUS_LABEL[status]}
                    </span>
                  </Button>
                </li>
              ))}
            </ol>
            {lead.actions.edit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ms-2 shrink-0 sm:ms-0"
                disabled={busy}
                onClick={onUnqualify}
              >
                {unqualified ? "Change reason" : "Mark unqualified"}
              </Button>
            )}
          </div>
          {unqualified && (
            <div className="mt-2 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                <LeadStatusBadge status="UNQUALIFIED" />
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
