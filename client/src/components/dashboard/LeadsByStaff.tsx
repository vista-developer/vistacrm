"use client";

import { ChartError } from "@/components/dashboard/ChartFrame";
import type { DeskRange } from "@/components/dashboard/DeskRange";
import { LeadsByStaffTable } from "@/components/dashboard/LeadsByStaffTable";
import { Skeleton } from "@/components/ui/skeleton";
import { deskRangeWords } from "@/lib/desk-range";
import { staffLeadsLink } from "@/lib/dashboard";
import { useGetDashboardLeadsByOwnerQuery } from "@/store/api/dashboardApi";

/**
 * Leads received per staff member in the tab's dates, and where those leads are now, for readers
 * who can see a team or the company. Every count above zero opens the Leads list with the same
 * owner, dates and status. Draws nothing for readers whose leads reach is their own.
 */
export function LeadsByStaff({ desk }: { desk: DeskRange }) {
  const { data, isLoading, isFetching, isError, refetch } =
    useGetDashboardLeadsByOwnerQuery(desk.range, { skip: desk.error !== null });
  if (desk.error) return null;
  if (!isLoading && !isError && data === null) return null;

  return (
    <section aria-labelledby="leads-by-staff" className="flex flex-col gap-2">
      <h3 id="leads-by-staff" className="text-sm font-semibold">
        Leads by staff
      </h3>
      {isError ? (
        <ChartError onRetry={() => void refetch()} retrying={isFetching} />
      ) : isLoading || !data ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : data.rows.length === 0 ? (
        <p className="rounded-xl bg-muted/30 px-3 py-4 text-sm text-muted-foreground">
          No leads received {deskRangeWords(desk.choice)}.
        </p>
      ) : (
        <LeadsByStaffTable
          rows={data.rows}
          totals={data.totals}
          linkFor={(column, ownerId) =>
            staffLeadsLink(column, data.from, data.to, ownerId)
          }
        />
      )}
    </section>
  );
}
