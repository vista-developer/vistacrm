"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
} from "@hugeicons/core-free-icons";
import { OptionSelect } from "@/components/common/OptionSelect";
import { MiniBar } from "@/components/dashboard/MiniBar";
import { PeriodSwitch, RankCard } from "@/components/dashboard/RankCard";
import { useStoredChoice } from "@/hooks/useStoredChoice";
import { FUNNEL_ACCENTS } from "@/lib/chart-colors";
import { dashboardLinks } from "@/lib/dashboard";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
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

const rowClass = cn(
  "flex min-h-10 items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none transition-colors max-md:min-h-11",
  "hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
);

function Rank({ n }: { n: number }) {
  return (
    <span className="w-6 shrink-0 text-muted-foreground tabular-nums">
      {n}.
    </span>
  );
}

function CurrencyPicker({
  id,
  currencies,
  value,
  onChange,
}: {
  id: string;
  currencies: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  if (currencies.length < 2) return null;
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        Currency
      </label>
      <OptionSelect
        id={id}
        className="w-24 max-md:h-11"
        value={value}
        options={currencies.map((code) => ({ value: code, label: code }))}
        onChange={onChange}
      />
    </div>
  );
}

function pickCurrency(
  picked: string | null,
  currencies: string[],
  companyCurrency?: string,
): string {
  if (picked && currencies.includes(picked)) return picked;
  if (companyCurrency && currencies.includes(companyCurrency))
    return companyCurrency;
  return currencies[0] ?? "";
}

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
  const top = data?.rows[0]?.count ?? 0;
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
      {data?.rows.map((row, index) => {
        const name = row.source?.name ?? "No source";
        const body: ReactNode = (
          <>
            <Rank n={index + 1} />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate font-medium">{name}</span>
              <MiniBar
                total={top}
                parts={[
                  {
                    value: row.count,
                    accent: FUNNEL_ACCENTS[index % FUNNEL_ACCENTS.length],
                  },
                ]}
              />
            </span>
            <span className="shrink-0 font-semibold tabular-nums">
              {row.count}
            </span>
          </>
        );
        return (
          <li key={row.source?.id ?? "none"}>
            {row.source ? (
              <Link
                href={dashboardLinks.leadSource(
                  row.source.id,
                  data.from,
                  data.to,
                )}
                className={rowClass}
              >
                {body}
              </Link>
            ) : (
              // The leads list cannot filter "no source", so this row is not a link.
              <div className={rowClass}>{body}</div>
            )}
          </li>
        );
      })}
      {data && data.others > 0 ? (
        <li className="px-2 py-1.5 text-xs text-muted-foreground">
          <span className="ms-8 tabular-nums">
            {data.others} more from other sources
          </span>
        </li>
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
      {data && group
        ? group.rows.map((row, index) => (
            <li key={row.account.id}>
              <Link
                href={dashboardLinks.paymentsOfCompany(
                  row.account.id,
                  data.from,
                  data.to,
                  currency,
                )}
                className={rowClass}
              >
                <Rank n={index + 1} />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {row.account.name}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {formatMoney(row.amount, currency)}
                </span>
              </Link>
            </li>
          ))
        : null}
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
      {data && group
        ? group.rows.map((row, index) => {
            const pct = row.changePercent;
            return (
              <li key={row.owner.id}>
                <Link
                  href={dashboardLinks.paymentsOfOwner(
                    row.owner.id,
                    data.from,
                    data.to,
                    currency,
                  )}
                  className={rowClass}
                >
                  <Rank n={index + 1} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">
                      {row.owner.name}
                      {row.owner.active ? null : (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          (inactive)
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      {pct !== null && pct !== 0 ? (
                        <HugeiconsIcon
                          icon={
                            pct > 0 ? ArrowUpRight01Icon : ArrowDownRight01Icon
                          }
                          strokeWidth={2}
                          className="size-3.5 shrink-0"
                          aria-hidden
                        />
                      ) : null}
                      <span className="truncate">
                        {pct === null
                          ? `Nothing received ${PREVIOUS_WORD[period]}`
                          : pct === 0
                            ? `Same as ${PREVIOUS_WORD[period]}`
                            : pct > 0
                              ? `${pct}% up on ${PREVIOUS_WORD[period]}`
                              : `${Math.abs(pct)}% down on ${PREVIOUS_WORD[period]}`}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {formatMoney(row.amount, currency)}
                  </span>
                </Link>
              </li>
            );
          })
        : null}
    </RankCard>
  );
}
