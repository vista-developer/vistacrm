"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { BillsComingUp } from "@/components/dashboard/BillsComingUp";
import { DashboardCharts } from "@/components/dashboard/DashboardCharts";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { DashboardSkeleton } from "@/components/dashboard/DashboardSkeleton";
import {
  LeadSourcesCard,
  TopClientsCard,
  TopStaffCard,
} from "@/components/dashboard/RankingCards";
import { DashboardStatCard } from "@/components/dashboard/DashboardStatCard";
import { OperationalOverview } from "@/components/dashboard/OperationalOverview";
import { OperationsDesk } from "@/components/dashboard/OperationsDesk";
import { ServiceWorkRing } from "@/components/dashboard/ServiceWorkRing";
import { useDashboardFocusRefetch } from "@/components/dashboard/useDashboardFocusRefetch";
import { statCardsFor } from "@/lib/dashboard";
import { useGetMeQuery } from "@/store/api/authApi";
import { useAppDispatch } from "@/store";
import { dashboardApi, useGetDashboardQuery } from "@/store/api/dashboardApi";
import type { Dashboard } from "@/types";

/** True when the reader may see nothing at all (every section is null). */
function hasNothing(data: Dashboard): boolean {
  return (
    Object.values(data.myWork).every((s) => s === null) &&
    Object.values(data.myRows).every((s) => s === null) &&
    Object.values(data.overview).every((s) => s === null) &&
    data.comingUp.bills === null
  );
}

/**
 * The dashboard: a greeting with refresh, four stat cards, the operations desk (needs attention,
 * today), a chart card (money, deals, leads) and a side column (service work ring, bills coming
 * up, quick actions). Every section the reader may not see is null and is not drawn. It reloads
 * when opened and when the tab is shown again (not within 30 seconds of the last load); no timer.
 */
export function DashboardView() {
  const { data: me } = useGetMeQuery();
  const { data, isLoading, isError, isFetching, refetch, fulfilledTimeStamp } =
    useGetDashboardQuery(undefined, { refetchOnMountOrArgChange: true });
  useDashboardFocusRefetch(fulfilledTimeStamp);
  const dispatch = useAppDispatch();

  if (isLoading) return <DashboardSkeleton />;
  if (!data) {
    return (
      <ContentSurface className="flex flex-col items-start gap-3">
        <Alert variant="destructive">
          <AlertTitle>The dashboard could not be loaded.</AlertTitle>
          <AlertDescription>
            {isError ? "Something went wrong. Try again." : "Try again."}
          </AlertDescription>
        </Alert>
        <Button
          variant="secondary"
          className="max-md:h-11"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          Try again
        </Button>
      </ContentSurface>
    );
  }
  if (hasNothing(data)) {
    return (
      <ContentSurface>
        <p className="text-sm text-muted-foreground">
          There is nothing for you here yet. Ask an admin to give your role
          access to leads, deals, follow-ups or service work.
        </p>
      </ContentSurface>
    );
  }

  const cards = statCardsFor(data);
  const { overview } = data;
  const hasDesk =
    Object.values(data.myRows).some((s) => s !== null) ||
    Object.values(overview).some((s) => s !== null);
  const hasCharts =
    overview.moneyReceived !== null ||
    overview.pipeline !== null ||
    overview.leads !== null;
  const firstName = me?.user.name.trim().split(/\s+/)[0];

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <DashboardHeader
        firstName={firstName}
        today={data.today}
        isRefreshing={isFetching}
        onRefresh={() =>
          // Reloads the page and the chart shown, which all carry the Dashboard tag.
          dispatch(dashboardApi.util.invalidateTags(["Dashboard"]))
        }
      />
      {cards.length > 0 ? (
        <section
          aria-label="Key figures"
          className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {cards.map((spec) => (
            <DashboardStatCard key={spec.key} spec={spec} />
          ))}
        </section>
      ) : null}
      {hasDesk || hasCharts ? (
        <div className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-4 md:gap-6">
            {hasDesk ? <OperationsDesk data={data} /> : null}
            {hasCharts ? <DashboardCharts data={data} /> : null}
          </div>
          <div className="flex min-w-0 flex-col gap-4 md:gap-6">
            {overview.serviceWork ? (
              <ServiceWorkRing serviceWork={overview.serviceWork} data={data} />
            ) : null}
            <OperationalOverview data={data} />
            {data.comingUp.bills ? (
              <BillsComingUp bills={data.comingUp.bills} />
            ) : null}
          </div>
        </div>
      ) : null}
      {overview.leads || overview.moneyReceived ? (
        <div className="grid grid-cols-1 items-stretch gap-4 md:gap-6 lg:grid-cols-3">
          <LeadSourcesCard />
          <TopClientsCard />
          <TopStaffCard />
        </div>
      ) : null}
    </div>
  );
}
