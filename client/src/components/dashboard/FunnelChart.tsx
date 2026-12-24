"use client";

import { useState } from "react";
import { OptionSelect } from "@/components/common/OptionSelect";
import { ChartError, ChartLoading } from "@/components/dashboard/ChartFrame";
import { FunnelView } from "@/components/dashboard/FunnelView";
import { DASHBOARD_FUNNEL_PERIODS } from "@/lib/constants";
import { dashboardLinks } from "@/lib/dashboard";
import { useGetDashboardFunnelQuery } from "@/store/api/dashboardApi";
import type { DashboardFunnelPeriod } from "@/types";

const PERIOD_LABEL: Record<DashboardFunnelPeriod, string> = {
  THIS_MONTH: "This month",
  LAST_MONTH: "Last month",
  LAST_3_MONTHS: "Last 3 months",
};
const PERIOD_OPTIONS = DASHBOARD_FUNNEL_PERIODS.map((value) => ({
  value,
  label: PERIOD_LABEL[value],
}));
const isPeriod = (value: string): value is DashboardFunnelPeriod =>
  DASHBOARD_FUNNEL_PERIODS.some((p) => p === value);

/**
 * The dashboard's lead funnel: a period switch and the funnel (`FunnelView`) for the leads added
 * in that period. Every step opens the leads list with the same dates and statuses. Loads only
 * while shown.
 */
export function FunnelChart() {
  const [period, setPeriod] = useState<DashboardFunnelPeriod>("THIS_MONTH");
  const { data, isLoading, isError, isFetching, refetch } =
    useGetDashboardFunnelQuery(period);

  const control = (
    <div className="flex items-center gap-2">
      <label htmlFor="dashboard-funnel-period" className="text-sm text-muted-foreground">
        Period
      </label>
      <OptionSelect
        id="dashboard-funnel-period"
        className="w-40 max-md:h-11"
        value={period}
        options={PERIOD_OPTIONS}
        onChange={(next) => {
          if (isPeriod(next)) setPeriod(next);
        }}
      />
    </div>
  );

  let body;
  if (isLoading) {
    body = <ChartLoading label="Loading the lead funnel" />;
  } else if (!data) {
    body = isError ? (
      <ChartError onRetry={() => void refetch()} retrying={isFetching} />
    ) : (
      <p className="text-sm text-muted-foreground">Lead figures are not available to you.</p>
    );
  } else {
    body = (
      <FunnelView
        data={data}
        linkFor={(step) =>
          step === "won"
            ? data.wonStageId
              ? dashboardLinks.deals([data.wonStageId])
              : null
            : dashboardLinks.funnelStep(step, data.from, data.to)
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">{control}</div>
      {body}
    </div>
  );
}
