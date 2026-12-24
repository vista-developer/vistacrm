"use client";

import { useState } from "react";
import { PeriodSwitch, RankCard } from "@/components/dashboard/RankCard";
import {
  CurrencyPicker,
  SourceRows,
  TopClientsList,
  TopStaffList,
  pickCurrency,
} from "@/components/dashboard/RankLists";
import { useStoredChoice } from "@/hooks/useStoredChoice";
import { dashboardLinks } from "@/lib/dashboard";
import {
  useGetDashboardLeadSourcesQuery,
  useGetDashboardTopClientsQuery,
  useGetDashboardTopStaffQuery,
} from "@/store/api/dashboardApi";
import type { DashboardLeadSourcePeriod, DashboardRankPeriod } from "@/types";

const SOURCE_PERIODS = ["THIS_MONTH", "LAST_MONTH", "LAST_3_MONTHS"] as const;
const SOURCE_OPTIONS: { value: DashboardLeadSourcePeriod; label: string }[] = [
  { value: "THIS_MONTH", label: "This month" },
  { value: "LAST_MONTH", label: "Last month" },
  { value: "LAST_3_MONTHS", label: "Last 3 months" },
];
const RANK_PERIODS = ["THIS_QUARTER", "THIS_YEAR"] as const;
const RANK_OPTIONS: { value: DashboardRankPeriod; label: string }[] = [
  { value: "THIS_QUARTER", label: "This quarter" },
  { value: "THIS_YEAR", label: "This year" },
];
const RANK_EMPTY: Record<DashboardRankPeriod, string> = {
  THIS_QUARTER: "No money received this quarter.",
  THIS_YEAR: "No money received this year.",
};
const PREVIOUS_WORD: Record<DashboardRankPeriod, string> = {
  THIS_QUARTER: "last quarter",
  THIS_YEAR: "last year",
};

/** Where leads came from: sources ranked by count, each with a thin bar sized by the top count. */
export function LeadSourcesCard() {
  const { stored, choose } = useStoredChoice<DashboardLeadSourcePeriod>(
    "vista.dashboard.sources",
    SOURCE_PERIODS,
  );
  const period = stored ?? "THIS_MONTH";
  const { data, isLoading, isFetching, isError, refetch } =
    useGetDashboardLeadSourcesQuery(period);
  if (!isLoading && !isError && data === null) return null;
  const state = isError
    ? "error"
    : isLoading || !data
      ? "loading"
      : data.rows.length === 0
        ? "empty"
        : "ready";
  return (
    <RankCard
      id="dashboard-sources"
      title="Where leads came from"
      controls={
        <PeriodSwitch
          label="Period"
          value={period}
          options={SOURCE_OPTIONS}
          onChange={choose}
        />
      }
      state={state}
      empty="No leads in this period."
      onRetry={() => void refetch()}
      retrying={isFetching}
    >
      {data ? (
        <SourceRows
          rows={data.rows}
          others={data.others}
          hrefFor={(sourceId) => dashboardLinks.leadSource(sourceId, data.from, data.to)}
        />
      ) : null}
    </RankCard>
  );
}

/** Top clients by money received, per currency, each row a link to those payments. */
export function TopClientsCard() {
  const { stored, choose } = useStoredChoice<DashboardRankPeriod>(
    "vista.dashboard.top-clients",
    RANK_PERIODS,
  );
  const period = stored ?? "THIS_QUARTER";
  const [picked, setPicked] = useState<string | null>(null);
  const { data, isLoading, isFetching, isError, refetch } =
    useGetDashboardTopClientsQuery(period);
  if (!isLoading && !isError && data === null) return null;
  const currencies = data?.byCurrency.map((c) => c.currency) ?? [];
  const currency = pickCurrency(picked, currencies, data?.companyCurrency);
  const group = data?.byCurrency.find((c) => c.currency === currency);
  const state = isError
    ? "error"
    : isLoading || !data
      ? "loading"
      : !group || group.rows.length === 0
        ? "empty"
        : "ready";
  return (
    <RankCard
      id="dashboard-top-clients"
      title="Top clients by money received"
      controls={
        <>
          <PeriodSwitch
            label="Period"
            value={period}
            options={RANK_OPTIONS}
            onChange={choose}
          />
          <CurrencyPicker
            id="dashboard-top-clients-currency"
            currencies={currencies}
            value={currency}
            onChange={setPicked}
          />
        </>
      }
      state={state}
      empty={RANK_EMPTY[period]}
      onRetry={() => void refetch()}
      retrying={isFetching}
    >
      {data && group ? (
        <TopClientsList
          rows={group.rows}
          currency={currency}
          hrefFor={(accountId) =>
            dashboardLinks.paymentsOfCompany(accountId, data.from, data.to, currency)
          }
        />
      ) : null}
    </RankCard>
  );
}

/** Top staff by money received on their deals, with a words-and-arrow comparison to last time. */
export function TopStaffCard() {
  const { stored, choose } = useStoredChoice<DashboardRankPeriod>(
    "vista.dashboard.top-staff",
    RANK_PERIODS,
  );
  const period = stored ?? "THIS_QUARTER";
  const [picked, setPicked] = useState<string | null>(null);
  const { data, isLoading, isFetching, isError, refetch } =
    useGetDashboardTopStaffQuery(period);
  if (!isLoading && !isError && data === null) return null;
  const currencies = data?.byCurrency.map((c) => c.currency) ?? [];
  const currency = pickCurrency(picked, currencies);
  const group = data?.byCurrency.find((c) => c.currency === currency);
  const state = isError
    ? "error"
    : isLoading || !data
      ? "loading"
      : !group || group.rows.length === 0
        ? "empty"
        : "ready";
  const previous = PREVIOUS_WORD[period];
  return (
    <RankCard
      id="dashboard-top-staff"
      title="Top staff by money received"
      controls={
        <>
          <PeriodSwitch
            label="Period"
            value={period}
            options={RANK_OPTIONS}
            onChange={choose}
          />
          <CurrencyPicker
            id="dashboard-top-staff-currency"
            currencies={currencies}
            value={currency}
            onChange={setPicked}
          />
        </>
      }
      state={state}
      empty={RANK_EMPTY[period]}
      onRetry={() => void refetch()}
      retrying={isFetching}
    >
      {data && group ? (
        <TopStaffList
          rows={group.rows}
          currency={currency}
          phrase={(pct) =>
            pct === null
              ? `Nothing received ${previous}`
              : pct === 0
                ? `Same as ${previous}`
                : pct > 0
                  ? `${pct}% up on ${previous}`
                  : `${Math.abs(pct)}% down on ${previous}`
          }
          hrefFor={(ownerId) =>
            dashboardLinks.paymentsOfOwner(ownerId, data.from, data.to, currency)
          }
        />
      ) : null}
    </RankCard>
  );
}
