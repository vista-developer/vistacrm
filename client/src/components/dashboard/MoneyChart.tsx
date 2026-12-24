"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { ChartError, ChartLoading } from "@/components/dashboard/ChartFrame";
import { MoneyBars, monthEnd } from "@/components/dashboard/MoneyBars";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { dashboardLinks } from "@/lib/dashboard";
import { formatMoney } from "@/lib/money";
import { useGetDashboardMoneyQuery } from "@/store/api/dashboardApi";

const RANGES = [6, 12] as const;
type Range = (typeof RANGES)[number];

/**
 * The dashboard's money chart: received and invoiced by month (`MoneyBars`), one currency at a
 * time. The server sends 12 months; "6 months" shows the latest six without a new request. Loads
 * only while its tab is shown.
 */
export function MoneyChart({ companyCurrency }: { companyCurrency: string }) {
  const { data, isLoading, isError, isFetching, refetch } = useGetDashboardMoneyQuery();
  const today = useCompanyToday();
  const [range, setRange] = useState<Range>(6);

  if (isLoading) return <ChartLoading label="Loading the money chart" />;
  if (!data) {
    return isError ? (
      <ChartError onRetry={() => void refetch()} retrying={isFetching} />
    ) : (
      <p className="text-sm text-muted-foreground">Money figures are not available to you.</p>
    );
  }

  return (
    <MoneyBars
      idPrefix="dashboard-money"
      months={data.months.slice(-range)}
      currencies={data.currencies}
      companyCurrency={companyCurrency}
      emptyText="No money received or invoiced in the last 12 months."
      leading={
        <ButtonGroup aria-label="Months shown">
          {RANGES.map((value) => (
            <Button
              key={value}
              type="button"
              variant={range === value ? "secondary" : "outline"}
              aria-pressed={range === value}
              className="max-md:h-11"
              onClick={() => setRange(value)}
            >
              {value} months
            </Button>
          ))}
        </ButtonGroup>
      }
      caption={(currency) => (
        <>
          Money received and invoiced by month, in {currency}. The last bar is the month so far.
          {data.testPaymentsLeftOut > 0
            ? ` ${data.testPaymentsLeftOut} test ${data.testPaymentsLeftOut === 1 ? "payment" : "payments"} left out.`
            : ""}
        </>
      )}
      linkFor={{
        received: (month, currency) =>
          dashboardLinks.moneyReceived(`${month}-01`, monthEnd(month, today), currency),
      }}
      footer={(currency) => {
        const totals = data.totals
          ?.find((t) => t.months === range)
          ?.byCurrency.find((c) => c.currency === currency);
        return totals ? (
          <p className="text-sm tabular-nums">
            <span className="text-muted-foreground">Received</span>{" "}
            <span className="font-medium">{formatMoney(totals.received, currency)}</span>
            {" · "}
            <span className="text-muted-foreground">Invoiced</span>{" "}
            <span className="font-medium">{formatMoney(totals.invoiced, currency)}</span>{" "}
            <span className="text-muted-foreground">in {range} months</span>
          </p>
        ) : null;
      }}
    />
  );
}
