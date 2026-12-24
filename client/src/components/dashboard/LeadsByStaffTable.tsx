"use client";

import Link from "next/link";
import { LEAD_STATUS_DOT } from "@/components/leads/LeadStatusBadge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  STAFF_HEAD,
  STAFF_HEAD_ROW,
  STAFF_ROW,
  STAFF_TABLE_WRAP,
  STAFF_TOTAL_ROW,
} from "@/components/dashboard/staff-table";
import { percentOf, type StaffColumn } from "@/lib/dashboard";
import { cn } from "@/lib/utils";
import type { DashboardStaffCounts } from "@/types";

type Column = {
  key: StaffColumn;
  label: string;
  dot?: string;
  /** Hidden on phones; the table also scrolls sideways. */
  wide?: boolean;
};

const COLUMNS: Column[] = [
  { key: "received", label: "Received" },
  {
    key: "atc",
    label: "Tried to contact",
    dot: LEAD_STATUS_DOT.ATC,
    wide: true,
  },
  { key: "contacted", label: "Contacted", dot: LEAD_STATUS_DOT.CONTACTED },
  {
    key: "qualified",
    label: "Qualified",
    dot: LEAD_STATUS_DOT.QUALIFIED,
    wide: true,
  },
  { key: "converted", label: "Converted", dot: LEAD_STATUS_DOT.CONVERTED },
  {
    key: "closed",
    label: "Closed",
    dot: LEAD_STATUS_DOT.UNQUALIFIED,
    wide: true,
  },
];

export type LeadsByStaffRow = DashboardStaffCounts & {
  /** Deals won from these leads; null without Deals view. Only shown with `extraColumns`. */
  won?: number | null;
};

function Count({
  value,
  href,
  label,
}: {
  value: number;
  href: string | null;
  label: string;
}) {
  if (value === 0 || !href) {
    return (
      <span className={value === 0 ? "text-muted-foreground" : "font-medium"}>
        {value}
      </span>
    );
  }
  return (
    <Link
      href={href}
      aria-label={`${value} ${label}`}
      className="inline-flex min-h-8 min-w-8 items-center justify-end rounded-md px-1 font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11 max-md:min-w-11"
    >
      {value}
    </Link>
  );
}

/**
 * Leads received per staff member and where those leads are now, as a table with a totals row.
 * Every count above zero opens the list `linkFor` names for that column and person (no person
 * means the totals row; null means plain text). `extraColumns` adds Won and Conversion, for the
 * Sales report. Used by the dashboard and the Sales report.
 */
export function LeadsByStaffTable({
  rows,
  totals,
  linkFor,
  extraColumns = false,
}: {
  rows: ({
    owner: { id: string; name: string; active: boolean };
  } & LeadsByStaffRow)[];
  totals: LeadsByStaffRow;
  linkFor: (column: StaffColumn, ownerId?: string) => string | null;
  extraColumns?: boolean;
}) {
  const extra = (c: LeadsByStaffRow) => (
    <>
      <TableCell className="text-right tabular-nums max-sm:hidden">
        {c.won === null || c.won === undefined ? (
          <span className="text-muted-foreground">–</span>
        ) : (
          c.won
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums max-sm:hidden">
        {c.received > 0 ? `${percentOf(c.converted, c.received)}%` : "–"}
      </TableCell>
    </>
  );
  return (
    <div className={STAFF_TABLE_WRAP}>
      <Table>
        <TableHeader>
          <TableRow className={STAFF_HEAD_ROW}>
            <TableHead className={STAFF_HEAD}>Staff</TableHead>
            {COLUMNS.map((col) => (
              <TableHead
                key={col.key}
                className={cn(
                  STAFF_HEAD,
                  "text-right",
                  col.wide && "max-sm:hidden",
                )}
              >
                <span className="inline-flex items-center justify-end gap-1.5">
                  {col.dot ? (
                    <span
                      aria-hidden
                      className={cn("size-2 rounded-full", col.dot)}
                    />
                  ) : null}
                  {col.label}
                </span>
              </TableHead>
            ))}
            {extraColumns ? (
              <>
                <TableHead
                  className={cn(STAFF_HEAD, "text-right max-sm:hidden")}
                >
                  Won
                </TableHead>
                <TableHead
                  className={cn(STAFF_HEAD, "text-right max-sm:hidden")}
                >
                  Conversion
                </TableHead>
              </>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.owner.id} className={STAFF_ROW}>
              <TableCell className="max-w-40 truncate font-medium">
                {row.owner.name}
                {row.owner.active ? null : (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    (inactive)
                  </span>
                )}
              </TableCell>
              {COLUMNS.map((col) => (
                <TableCell
                  key={col.key}
                  className={cn(
                    "text-right tabular-nums",
                    col.wide && "max-sm:hidden",
                  )}
                >
                  <Count
                    value={row[col.key]}
                    href={linkFor(col.key, row.owner.id)}
                    label={`${col.label.toLowerCase()} leads for ${row.owner.name}`}
                  />
                </TableCell>
              ))}
              {extraColumns ? extra(row) : null}
            </TableRow>
          ))}
          <TableRow className={STAFF_TOTAL_ROW}>
            <TableCell>Total</TableCell>
            {COLUMNS.map((col) => (
              <TableCell
                key={col.key}
                className={cn(
                  "text-right tabular-nums",
                  col.wide && "max-sm:hidden",
                )}
              >
                <Count
                  value={totals[col.key]}
                  href={linkFor(col.key)}
                  label={`${col.label.toLowerCase()} leads in total`}
                />
              </TableCell>
            ))}
            {extraColumns ? extra(totals) : null}
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
