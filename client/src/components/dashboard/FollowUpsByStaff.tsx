"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { ChartError } from "@/components/dashboard/ChartFrame";
import type { DeskRange } from "@/components/dashboard/DeskRange";
import {
  STAFF_HEAD,
  STAFF_HEAD_ROW,
  STAFF_ROW,
  STAFF_TABLE_WRAP,
  STAFF_TOTAL_ROW,
} from "@/components/dashboard/staff-table";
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
import { deskRangeWords } from "@/lib/desk-range";
import { cn } from "@/lib/utils";
import { useGetDashboardFollowUpsByOwnerQuery } from "@/store/api/dashboardApi";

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
      className={cn(
        "inline-flex min-h-8 min-w-8 items-center justify-end rounded-md px-1 font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11 max-md:min-w-11",
        late && LATE_TEXT_CLASS,
      )}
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

const COLUMNS = [
  { key: "due", label: "Due", noun: "follow-ups due" },
  { key: "done", label: "Done", noun: "done follow-ups" },
  { key: "open", label: "Open", noun: "open follow-ups" },
  { key: "late", label: "Late", noun: "late follow-ups" },
] as const;

/**
 * Follow-ups due in the tab's dates, per assignee: due, done, open and late. Late is red with the
 * alert icon and the column's word. Each count opens the follow-ups list with the same person
 * and dates. Draws nothing for Own-scope readers.
 */
export function FollowUpsByStaff({ desk }: { desk: DeskRange }) {
  const { data, isLoading, isFetching, isError, refetch } =
    useGetDashboardFollowUpsByOwnerQuery(desk.range, {
      skip: desk.error !== null,
    });
  if (desk.error) return null;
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
        <p className="rounded-xl bg-muted/30 px-3 py-4 text-sm text-muted-foreground">
          No follow-ups due {deskRangeWords(desk.choice)}.
        </p>
      ) : (
        <div className={STAFF_TABLE_WRAP}>
          <Table>
            <TableHeader>
              <TableRow className={STAFF_HEAD_ROW}>
                <TableHead className={STAFF_HEAD}>Staff</TableHead>
                {COLUMNS.map((col) => (
                  <TableHead
                    key={col.key}
                    className={cn(STAFF_HEAD, "text-right")}
                  >
                    {col.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => (
                <TableRow key={row.assignee.id} className={STAFF_ROW}>
                  <TableCell className="max-w-40 truncate font-medium">
                    {row.assignee.name}
                    {row.assignee.active ? null : (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        (inactive)
                      </span>
                    )}
                  </TableCell>
                  {COLUMNS.map((col) => (
                    <TableCell
                      key={col.key}
                      className="text-right tabular-nums"
                    >
                      <Count
                        late={col.key === "late"}
                        value={row[col.key]}
                        href={dashboardLinks.followUpsDue(
                          row.assignee.id,
                          col.key,
                          data.from,
                          data.to,
                        )}
                        label={`${col.noun} for ${row.assignee.name}`}
                      />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              <TableRow className={STAFF_TOTAL_ROW}>
                <TableCell>Total</TableCell>
                {COLUMNS.map((col) => (
                  <TableCell key={col.key} className="text-right tabular-nums">
                    <Count
                      late={col.key === "late"}
                      value={data.totals[col.key]}
                      href={dashboardLinks.followUpsDue(
                        undefined,
                        col.key,
                        data.from,
                        data.to,
                      )}
                      label={`${col.noun} in total`}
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
