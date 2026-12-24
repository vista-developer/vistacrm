"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { ChartError } from "@/components/dashboard/ChartFrame";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { dashboardLinks, LATE_TEXT_CLASS } from "@/lib/dashboard";
import { cn } from "@/lib/utils";
import { useGetDashboardFollowUpsByOwnerQuery } from "@/store/api/dashboardApi";

const countClass =
  "inline-flex min-h-8 min-w-8 items-center justify-end rounded-md px-1 font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11 max-md:min-w-11";

function Count({
  value,
  href,
  label,
  late = false,
}: {
  value: number;
  href: string;
  label: string;
  late?: boolean;
}) {
  if (value === 0) return <span className="text-muted-foreground">0</span>;
  return (
    <Link
      href={href}
      aria-label={`${value} ${label}`}
      className={cn(countClass, late && LATE_TEXT_CLASS)}
    >
      {late ? (
        <HugeiconsIcon
          icon={Alert02Icon}
          strokeWidth={2}
          className="me-1 size-3.5"
          aria-hidden
        />
      ) : null}
      {value}
    </Link>
  );
}

/**
 * Open follow-ups per assignee: open, due today and late. Late is red with the alert icon and the
 * column's word. Each count opens the follow-ups list with that person's `due` filter (late, today
 * or all open).
 */
export function FollowUpsByStaff() {
  const { data, isLoading, isFetching, isError, refetch } =
    useGetDashboardFollowUpsByOwnerQuery();
  if (!isLoading && !isError && data === null) return null;
  return (
    <section
      aria-labelledby="follow-ups-by-staff"
      className="flex flex-col gap-2"
    >
      <h3 id="follow-ups-by-staff" className="text-sm font-semibold">
        Follow-ups by staff
      </h3>
      {isError ? (
        <ChartError onRetry={() => void refetch()} retrying={isFetching} />
      ) : isLoading || !data ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : data.rows.length === 0 ? (
        <p className="rounded-xl px-3 py-4 text-sm text-muted-foreground">
          No open follow-ups.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff</TableHead>
                <TableHead className="text-right">Open</TableHead>
                <TableHead className="text-right">Due today</TableHead>
                <TableHead className="text-right">Late</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => (
                <TableRow key={row.assignee.id}>
                  <TableCell className="max-w-40 truncate font-medium">
                    {row.assignee.name}
                    {row.assignee.active ? null : (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        (inactive)
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Count
                      value={row.open}
                      href={dashboardLinks.followUpsOf(row.assignee.id, "open")}
                      label={`open follow-ups for ${row.assignee.name}`}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Count
                      value={row.today}
                      href={dashboardLinks.followUpsOf(
                        row.assignee.id,
                        "today",
                      )}
                      label={`follow-ups due today for ${row.assignee.name}`}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Count
                      late
                      value={row.late}
                      href={dashboardLinks.followUpsOf(row.assignee.id, "late")}
                      label={`late follow-ups for ${row.assignee.name}`}
                    />
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="font-semibold">
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">
                  <Count
                    value={data.totals.open}
                    href={dashboardLinks.followUpsOf(undefined, "open")}
                    label="open follow-ups in total"
                  />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Count
                    value={data.totals.today}
                    href={dashboardLinks.followUpsOf(undefined, "today")}
                    label="follow-ups due today in total"
                  />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Count
                    late
                    value={data.totals.late}
                    href={dashboardLinks.followUpsOf(undefined, "late")}
                    label="late follow-ups in total"
                  />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
