"use client";

import { useState } from "react";
import Link from "next/link";
import { OptionSelect } from "@/components/common/OptionSelect";
import { ChartEmpty, ChartError, ChartLoading } from "@/components/dashboard/ChartFrame";
import { FunnelChart as BklitFunnelChart } from "@/components/charts/funnel-chart";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useMinWidth } from "@/hooks/useMinWidth";
import {
  ACCENT_DOT,
  ACCENT_VAR,
  BKLIT_VARS,
  FUNNEL_ACCENTS,
} from "@/lib/chart-colors";
import { DASHBOARD_FUNNEL_PERIODS } from "@/lib/constants";
import {
  dashboardLinks,
  funnelSteps,
  percentOf,
  type FunnelStep,
} from "@/lib/dashboard";
import { cn } from "@/lib/utils";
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

const rowClass =
  "flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 text-sm outline-none transition-colors";
const linkRowClass =
  "hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * The lead funnel for the leads added in a period: added, contacted, qualified, converted, won,
 * drawn as a funnel with one colour per step. Beside it, row for row, a list gives each step's
 * count and its share of the leads added; it is the text version, and every step opens the leads
 * list with the same dates and statuses. Won has no lead list, so its row opens the won deals
 * and says so. The picture does not move. Loads only while shown.
 */
export function FunnelChart() {
  const [period, setPeriod] = useState<DashboardFunnelPeriod>("THIS_MONTH");
  const { data, isLoading, isError, isFetching, refetch } =
    useGetDashboardFunnelQuery(period);
  const reduceMotion = usePrefersReducedMotion();
  const wide = useMinWidth(640);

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
  } else if (data.funnel.added === 0) {
    body = (
      <ChartEmpty>No leads added in this period.</ChartEmpty>
    );
  } else {
    const steps = funnelSteps(data.funnel);
    const also = data.alsoCounted;
    const rows = steps.map((s, index) => {
      const dot = (
        <span
          aria-hidden
          className={cn("size-2.5 shrink-0 rounded-full", ACCENT_DOT[FUNNEL_ACCENTS[index]])}
        />
      );
      if (s.key === "won") {
        if (s.count === null) {
          return (
            <div key={s.key} className={rowClass}>
              {dot}
              <span className="flex-1">Won</span>
              <span className="text-muted-foreground">You can&apos;t see deals</span>
            </div>
          );
        }
        const inner = (
          <>
            {dot}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">Won</span>
              {data.wonStageId ? (
                <span className="text-xs text-primary">See won deals</span>
              ) : null}
            </span>
            <span className="font-semibold tabular-nums">{s.count}</span>
            <span className="w-12 text-end text-xs text-muted-foreground tabular-nums">
              {percentOf(s.count, data.funnel.added)}%
            </span>
          </>
        );
        return data.wonStageId ? (
          <Link
            key={s.key}
            href={dashboardLinks.deals([data.wonStageId])}
            className={cn(rowClass, linkRowClass)}
          >
            {inner}
          </Link>
        ) : (
          <div key={s.key} className={rowClass}>
            {inner}
          </div>
        );
      }
      return (
        <Link
          key={s.key}
          href={dashboardLinks.funnelStep(s.key as FunnelStep, data.from, data.to)}
          className={cn(rowClass, linkRowClass)}
        >
          {dot}
          <span className="flex-1 font-medium">{s.label}</span>
          <span className="font-semibold tabular-nums">{s.count}</span>
          <span className="w-12 text-end text-xs text-muted-foreground tabular-nums">
            {percentOf(s.count ?? 0, data.funnel.added)}%
          </span>
        </Link>
      );
    });
    body = (
      <figure className="flex flex-col gap-3">
        <figcaption className="text-sm text-muted-foreground">
          Leads added in this period and how far they have got today. Each percent is the share of
          the {data.funnel.added} added.
        </figcaption>
        <BklitFunnelChart
          aria-hidden
          className={cn("min-h-72", BKLIT_VARS)}
          data={steps.flatMap((s, index) =>
            s.count !== null && s.count > 0
              ? [
                  {
                    label: s.label,
                    value: s.count,
                    color: ACCENT_VAR[FUNNEL_ACCENTS[index]],
                  },
                ]
              : [],
          )}
          orientation={wide ? "horizontal" : "vertical"}
          enterTransition={reduceMotion ? { duration: 0 } : undefined}
          staggerDelay={reduceMotion ? 0 : undefined}
        />
        <div className="grid gap-1 sm:grid-cols-2" role="list" aria-label="Funnel steps">
          {rows.map((row, i) => (
            <div key={i} role="listitem">
              {row}
            </div>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Also: {also.stillNew} still new, {also.attempted} tried to reach, {also.unqualified}{" "}
          unqualified, {also.junk} junk.
        </p>
      </figure>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">{control}</div>
      {body}
    </div>
  );
}
