"use client";

import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LATE_TEXT_CLASS } from "@/lib/dashboard";
import { cn } from "@/lib/utils";
import type { ServiceOutcome, ServiceOutcomeCounts } from "@/types";

type Column = {
  key: "due" | "onTime" | "doneLate" | "skipped" | "open" | "lateNow";
  label: string;
  outcome?: ServiceOutcome;
  /** Hidden on phones; the table also scrolls sideways. */
  wide?: boolean;
};

const COLUMNS: Column[] = [
  { key: "due", label: "Due" },
  { key: "onTime", label: "On time", outcome: "ON_TIME" },
  { key: "doneLate", label: "Done late", outcome: "DONE_LATE", wide: true },
  { key: "skipped", label: "Skipped", outcome: "SKIPPED", wide: true },
  { key: "open", label: "Open", outcome: "OPEN", wide: true },
  { key: "lateNow", label: "Late now", outcome: "LATE_NOW" },
];

function Count({
  value,
  href,
  label,
  late,
}: {
  value: number;
  href: string | null;
  label: string;
  late?: boolean;
}) {
  if (value === 0 || !href) {
    return (
      <span className={value === 0 ? "text-muted-foreground" : "font-medium"}>{value}</span>
    );
  }
  return (
    <Link
      href={href}
      aria-label={`${value} ${label}`}
      className={cn(
        "inline-flex min-h-8 min-w-8 items-center justify-end rounded-md px-1 font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11 max-md:min-w-11",
        late && LATE_TEXT_CLASS,
      )}
    >
      {value}
    </Link>
  );
}

/**
 * Work due in the period, one row per service or person: due, on time, done late, skipped, open,
 * late now and the on-time rate. Each count above zero opens the Services list with the same due
 * dates, outcome and service or person (`linkFor`; null is plain text). Late now says "late" in
 * its heading, and is also coloured, never by colour alone.
 */
export function ServiceOutcomeTable({
  nameHeader,
  rows,
  linkFor,
  emptyText,
}: {
  nameHeader: string;
  rows: ({ id: string; name: string; inactive?: boolean } & ServiceOutcomeCounts)[];
  linkFor: (id: string, outcome?: ServiceOutcome) => string | null;
  emptyText: string;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{nameHeader}</TableHead>
            {COLUMNS.map((col) => (
              <TableHead
                key={col.key}
                className={cn("text-right", col.wide && "max-sm:hidden")}
              >
                {col.label}
              </TableHead>
            ))}
            <TableHead className="text-right">On-time rate</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="max-w-44 truncate font-medium">
                {row.name}
                {row.inactive ? (
                  <span className="font-normal text-muted-foreground"> (inactive)</span>
                ) : null}
              </TableCell>
              {COLUMNS.map((col) => (
                <TableCell
                  key={col.key}
                  className={cn("text-right tabular-nums", col.wide && "max-sm:hidden")}
                >
                  <Count
                    value={row[col.key]}
                    href={linkFor(row.id, col.outcome)}
                    label={`${col.label.toLowerCase()} for ${row.name}`}
                    late={col.key === "lateNow"}
                  />
                </TableCell>
              ))}
              <TableCell className="text-right tabular-nums">
                {row.onTimeRate === null ? (
                  <span className="text-muted-foreground">–</span>
                ) : (
                  `${row.onTimeRate}%`
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
