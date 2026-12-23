"use client";

import { AutoProformaNotice } from "@/components/proformas/AutoProformaNotice";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { companyParts, formatClock, shortDay } from "@/lib/company-time";
import { cn } from "@/lib/utils";
import type { AutoProformaView, ClientEmailRow } from "@/types";

const KIND_LABEL: Record<ClientEmailRow["kind"], string> = {
  PROFORMA: "Proforma",
  DUE: "Reminder",
  OVERDUE: "Overdue reminder",
};

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * What the client was sent for a period and what is planned, from the server's `clientEmails`:
 * "Proforma · sent 25 Jan, 9:00 AM · 2 contacts", "Reminder · planned 1 Feb, 9:00 AM", "Overdue
 * reminder · not sent: paid before the reminder". Names and addresses are never listed. With an
 * "every day" schedule it says what follows the next planned one. Shows the automatic proforma's
 * notice above the rows, and why the client is not reminded when no proforma went out.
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
  const zone = useCompanyTimeZone();
  const today = useCompanyToday();
  const when = (at: string) =>
    `${shortDay(companyParts(at, zone).date, today)}, ${formatClock(at, zone)}`;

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

  function statusText(row: ClientEmailRow): string {
    switch (row.state) {
      case "SENT":
        return `sent ${when(row.at)}`;
      case "PLANNED":
        return `planned ${when(row.at)}`;
      case "SKIPPED":
        return `not sent${row.note ? `: ${row.note}` : ""}`;
      case "NOT_DELIVERED":
        // The server's note already says which: "May not have arrived" or "Could not be delivered".
        return `${lowerFirst(row.note ?? "may not have arrived")} (${when(row.at)})`;
    }
  }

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
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing sent to the client for this period yet.
        </p>
      ) : (
        <ul className="divide-y divide-border/60">
          {shown.map((row, index) => (
            <li
              key={`${row.kind}-${row.state}-${row.at}-${index}`}
              className="flex flex-wrap items-baseline gap-x-2 py-2 text-sm first:pt-0"
            >
              <span
                className={cn(
                  "font-medium",
                  row.state === "SKIPPED" && "text-muted-foreground",
                )}
              >
                {KIND_LABEL[row.kind]}
              </span>
              <span className="text-muted-foreground">
                · {statusText(row)}
                {row.contacts > 0
                  ? ` · ${row.contacts} ${row.contacts === 1 ? "contact" : "contacts"}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {everyDay && hasPlannedReminder ? (
        <p className="text-sm text-muted-foreground">
          Then every working day until paid.
        </p>
      ) : null}
    </div>
  );
}
