"use client";

import { ClientEmailRows } from "@/components/common/ClientEmailRows";
import { AutoProformaNotice } from "@/components/proformas/AutoProformaNotice";
import type { AutoProformaView, ClientEmailRow } from "@/types";

/**
 * What the client was sent for a period and what is planned, from the server's `clientEmails`
 * (the rows are `ClientEmailRows`). With an "every day" schedule it says what follows the next
 * planned one. Shows the automatic proforma's notice above the rows, and why the client is not
 * reminded when no proforma went out.
 */
export function ClientEmailList({
  rows,
  automatic,
  everyDay,
  noProforma,
}: {
  rows: ClientEmailRow[];
  automatic: AutoProformaView | null;
  /** The client schedule is "every day": the list holds only the next planned one. */
  everyDay: boolean;
  /** No proforma with a link was sent, so client reminders do not go. */
  noProforma: boolean;
}) {
  // Planned reminders would mislead while there is no proforma to remind about.
  const shown = noProforma
    ? rows.filter((row) => row.state !== "PLANNED" || row.kind === "PROFORMA")
    : rows;
  const hasPlannedReminder = shown.some(
    (row) => row.state === "PLANNED" && row.kind !== "PROFORMA",
  );
  // The job ended without sending anything and without a reason to show: the team made the
  // proforma, the deal was closed, or nothing was due.
  const jobQuiet =
    automatic !== null &&
    automatic.status === "DONE" &&
    !automatic.message &&
    !automatic.emailedAt;
  const hasSkip = shown.some((row) => row.state === "SKIPPED");

  return (
    <div className="grid gap-2">
      {jobQuiet ? (
        <p className="text-sm text-muted-foreground">
          The app did not send this period&apos;s proforma by itself. Your team
          made it, or the deal is closed.
        </p>
      ) : automatic ? (
        <AutoProformaNotice
          automatic={automatic}
          pendingText="Making the proforma for the client…"
        />
      ) : null}
      {noProforma && !hasSkip ? (
        <p className="text-sm text-muted-foreground">
          No proforma was sent, so the client is not reminded. Your team still is.
        </p>
      ) : null}
      <ClientEmailRows
        rows={shown}
        emptyText="Nothing sent to the client for this period yet."
      />
      {everyDay && hasPlannedReminder ? (
        <p className="text-sm text-muted-foreground">
          Then every working day until paid.
        </p>
      ) : null}
    </div>
  );
}
