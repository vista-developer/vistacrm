"use client";

import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { companyParts, formatClock, shortDay } from "@/lib/company-time";
import { cn } from "@/lib/utils";
import type { ClientEmailRow } from "@/types";

const KIND_LABEL: Record<ClientEmailRow["kind"], string> = {
  PROFORMA: "Proforma",
  DUE: "Reminder",
  OVERDUE: "Overdue reminder",
  DOCUMENT_REQUEST: "Request for documents",
  DOCUMENT_REMINDER: "Reminder about documents",
};

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * The rows of "what the client was sent and what is planned": "Proforma · sent 25 Jan, 9:00 AM · 2
 * contacts", "Reminder · planned 1 Feb, 9:00 AM", "Overdue reminder · not sent: paid before the
 * reminder". Names and addresses are never listed (the server sends counts only). Shared by the
 * billing period sheet (`ClientEmailList`) and the service work sheet.
 */
export function ClientEmailRows({
  rows,
  emptyText,
}: {
  rows: ClientEmailRow[];
  /** Shown when there are no rows. */
  emptyText: string;
}) {
  const zone = useCompanyTimeZone();
  const today = useCompanyToday();
  const when = (at: string) =>
    `${shortDay(companyParts(at, zone).date, today)}, ${formatClock(at, zone)}`;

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

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  }
  return (
    <ul className="divide-y divide-border/60">
      {rows.map((row, index) => (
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
  );
}
