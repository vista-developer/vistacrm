"use client";

import Link from "next/link";
import { ChartError } from "@/components/dashboard/ChartFrame";
import { LEAD_STATUS_DOT } from "@/components/leads/LeadStatusBadge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useStoredChoice } from "@/hooks/useStoredChoice";
import { staffLeadsLink, type StaffColumn } from "@/lib/dashboard";
import { cn } from "@/lib/utils";
import { useGetDashboardLeadsByOwnerQuery } from "@/store/api/dashboardApi";
import type { DashboardStaffCounts, DashboardStaffPeriod } from "@/types";

const PERIODS = ["TODAY", "THIS_MONTH", "LAST_MONTH"] as const;
const PERIOD_LABEL: Record<DashboardStaffPeriod, string> = {
  TODAY: "Today",
  THIS_MONTH: "This month",
  LAST_MONTH: "Last month",
};
const EMPTY_TEXT: Record<DashboardStaffPeriod, string> = {
  TODAY: "No leads received today.",
  THIS_MONTH: "No leads received this month.",
  LAST_MONTH: "No leads received last month.",
};

type Column = {
  key: StaffColumn;
  label: string;
  dot?: string;
  /** Hidden on phones; the table also scrolls sideways. */
  wide?: boolean;
};

const COLUMNS: Column[] = [
  { key: "received", label: "Received" },
  { key: "atc", label: "Tried to contact", dot: LEAD_STATUS_DOT.ATC, wide: true },
  { key: "contacted", label: "Contacted", dot: LEAD_STATUS_DOT.CONTACTED },
  { key: "qualified", label: "Qualified", dot: LEAD_STATUS_DOT.QUALIFIED, wide: true },
  { key: "converted", label: "Converted", dot: LEAD_STATUS_DOT.CONVERTED },
  { key: "closed", label: "Closed", dot: LEAD_STATUS_DOT.UNQUALIFIED, wide: true },
];

function Count({
  value,
  href,
  label,
}: {
  value: number;
  href: string;
  label: string;
}) {
  if (value === 0) {
    return <span className="text-muted-foreground">0</span>;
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
 * Leads received per staff member and where those leads are now, for readers who can see a team
 * or the company. Today, this month or last month (remembered on this device). Every count above
 * zero opens the Leads list with the same owner, dates and status. Draws nothing for readers
 * whose leads reach is their own.
 */
export function LeadsByStaff() {
  const { stored, choose } = useStoredChoice<DashboardStaffPeriod>(
    "vista.dashboard.staff",
    PERIODS,
  );
  const period = stored ?? "TODAY";
  const { data, isLoading, isFetching, isError, refetch } =
    useGetDashboardLeadsByOwnerQuery(period);

  if (!isLoading && !isError && data === null) return null;

  const counts = (c: DashboardStaffCounts, key: StaffColumn): number => c[key];

  return (
    <section aria-labelledby="leads-by-staff" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="leads-by-staff" className="text-sm font-semibold">
          Leads by staff
        </h3>
        <ButtonGroup aria-label="Period">
          {PERIODS.map((value) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={period === value ? "secondary" : "outline"}
              aria-pressed={period === value}
              className="max-md:h-11"
              onClick={() => choose(value)}
            >
              {PERIOD_LABEL[value]}
            </Button>
          ))}
        </ButtonGroup>
      </div>
      {isError ? (
        <ChartError onRetry={() => void refetch()} retrying={isFetching} />
      ) : isLoading || !data ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : data.rows.length === 0 ? (
        <p className="rounded-xl px-3 py-4 text-sm text-muted-foreground">
          {EMPTY_TEXT[period]}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff</TableHead>
                {COLUMNS.map((col) => (
                  <TableHead
                    key={col.key}
                    className={cn("text-right", col.wide && "max-sm:hidden")}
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
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => (
                <TableRow key={row.owner.id}>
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
                      className={cn("text-right tabular-nums", col.wide && "max-sm:hidden")}
                    >
                      <Count
                        value={counts(row, col.key)}
                        href={staffLeadsLink(col.key, data.from, data.to, row.owner.id)}
                        label={`${col.label.toLowerCase()} leads for ${row.owner.name}`}
                      />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              <TableRow className="font-semibold">
                <TableCell>Total</TableCell>
                {COLUMNS.map((col) => (
                  <TableCell
                    key={col.key}
                    className={cn("text-right tabular-nums", col.wide && "max-sm:hidden")}
                  >
                    <Count
                      value={counts(data.totals, col.key)}
                      href={staffLeadsLink(col.key, data.from, data.to)}
                      label={`${col.label.toLowerCase()} leads in total`}
                    />
                  </TableCell>
                ))}
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
