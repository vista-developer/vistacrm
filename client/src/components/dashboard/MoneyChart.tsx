"use client";

import { useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ButtonGroup } from "@/components/ui/button-group";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
} from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { OptionSelect } from "@/components/common/OptionSelect";
import {
  ChartEmpty,
  ChartError,
  ChartFrame,
  ChartLoading,
} from "@/components/dashboard/ChartFrame";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { MONEY_CHART_CONFIG, MONEY_DOT } from "@/lib/chart-colors";
import { dashboardLinks } from "@/lib/dashboard";
import { formatMoney } from "@/lib/money";
import { useGetDashboardMoneyQuery } from "@/store/api/dashboardApi";
import type { DashboardMoney, DashboardMoneyCell } from "@/types";

const RANGES = [6, 12] as const;
type Range = (typeof RANGES)[number];

const MONTH_SHORT = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const MONTH_LONG = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function monthDate(key: string): Date {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1));
}

/** The last day of a "YYYY-MM" month, or today when that month is not over yet. */
function monthEnd(key: string, today: string): string {
  const [year, month] = key.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const end = `${key}-${String(last).padStart(2, "0")}`;
  return end > today ? today : end;
}

/** Axis ticks only: 12000 becomes "12k". The tooltip and the table show the exact amounts. */
function shortNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${+(value / 1_000_000).toFixed(1)}m`;
  if (abs >= 1_000) return `${+(value / 1_000).toFixed(1)}k`;
  return String(value);
}

type Row = {
  month: string;
  label: string;
  longLabel: string;
  received: number;
  invoiced: number;
  cell: DashboardMoneyCell;
};

function rowsFor(data: DashboardMoney, currency: string, range: Range, today: string): Row[] {
  return data.months.slice(-range).map((m) => {
    const cell: DashboardMoneyCell = m.byCurrency.find((c) => c.currency === currency) ?? {
      currency,
      received: "0",
      payments: 0,
      invoicedNet: "0",
      invoicedVat: "0",
      invoicedTotal: "0",
      invoices: 0,
    };
    const current = m.month === today.slice(0, 7);
    return {
      month: m.month,
      label: MONTH_SHORT.format(monthDate(m.month)),
      longLabel: `${MONTH_LONG.format(monthDate(m.month))}${current ? ", so far" : ""}`,
      // Plotted exactly as sent; the tooltip and table print the strings.
      received: Number(cell.received),
      invoiced: Number(cell.invoicedTotal),
      cell,
    };
  });
}

function MoneyTooltip({
  active,
  payload,
  currency,
}: {
  active?: boolean;
  payload?: { payload: Row }[];
  currency: string;
}) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const { cell } = row;
  return (
    <div className="grid min-w-44 gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium">{row.longLabel}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span aria-hidden className={`size-2.5 rounded-[2px] ${MONEY_DOT.received}`} />
          Received
        </span>
        <span className="font-medium tabular-nums">{formatMoney(cell.received, currency)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span aria-hidden className={`size-2.5 rounded-[2px] ${MONEY_DOT.invoiced}`} />
          Invoiced
        </span>
        <span className="font-medium tabular-nums">{formatMoney(cell.invoicedTotal, currency)}</span>
      </div>
      <div className="text-muted-foreground tabular-nums">
        Net {formatMoney(cell.invoicedNet, currency)} + VAT {formatMoney(cell.invoicedVat, currency)}
      </div>
    </div>
  );
}

/**
 * Money received and invoiced by month, one currency at a time (the amounts of two currencies are
 * never added or drawn on one axis). Received is gross money in; invoiced is net plus VAT of the
 * tax invoices, so gross is compared with gross. The server sends 12 months; "6 months" shows the
 * latest six without a new request. Loads only while its tab is shown.
 */
export function MoneyChart({ companyCurrency }: { companyCurrency: string }) {
  const { data, isLoading, isError, isFetching, refetch } = useGetDashboardMoneyQuery();
  const today = useCompanyToday();
  const reduceMotion = usePrefersReducedMotion();
  const [range, setRange] = useState<Range>(6);
  const [picked, setPicked] = useState<string | null>(null);

  if (isLoading) return <ChartLoading label="Loading the money chart" />;
  if (!data) {
    return isError ? (
      <ChartError onRetry={() => void refetch()} retrying={isFetching} />
    ) : (
      <p className="text-sm text-muted-foreground">Money figures are not available to you.</p>
    );
  }
  if (data.currencies.length === 0) {
    return (
      <ChartEmpty>No money received or invoiced in the last 12 months.</ChartEmpty>
    );
  }
  const currency =
    picked && data.currencies.includes(picked)
      ? picked
      : data.currencies.includes(companyCurrency)
        ? companyCurrency
        : data.currencies[0];
  const rows = rowsFor(data, currency, range, today);
  const totals = data.totals
    ?.find((t) => t.months === range)
    ?.byCurrency.find((c) => c.currency === currency);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        {data.currencies.length > 1 ? (
          <div className="flex items-center gap-2">
            <label htmlFor="dashboard-money-currency" className="text-sm text-muted-foreground">
              Currency
            </label>
            <OptionSelect
              id="dashboard-money-currency"
              className="w-28 max-md:h-11"
              value={currency}
              options={data.currencies.map((code) => ({ value: code, label: code }))}
              onChange={setPicked}
            />
          </div>
        ) : null}
      </div>
      <ChartFrame
        tableLabel="money received and invoiced by month"
        caption={
          <>
            Money received and invoiced by month, in {currency}. The last bar is the month so far.
            {data.testPaymentsLeftOut > 0
              ? ` ${data.testPaymentsLeftOut} test ${data.testPaymentsLeftOut === 1 ? "payment" : "payments"} left out.`
              : ""}
          </>
        }
        table={(visible) => (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead className="text-end">Received</TableHead>
                  <TableHead className="text-end">Invoiced net</TableHead>
                  <TableHead className="text-end">VAT</TableHead>
                  <TableHead className="text-end">Invoiced total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.month}>
                    <TableCell>{row.longLabel}</TableCell>
                    <TableCell className="text-end tabular-nums">
                      {visible && row.cell.payments > 0 ? (
                        <Link
                          href={dashboardLinks.moneyReceived(
                            `${row.month}-01`,
                            monthEnd(row.month, today),
                            currency,
                          )}
                          className="underline underline-offset-4"
                        >
                          {formatMoney(row.cell.received, currency)}
                        </Link>
                      ) : (
                        formatMoney(row.cell.received, currency)
                      )}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {formatMoney(row.cell.invoicedNet, currency)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {formatMoney(row.cell.invoicedVat, currency)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {formatMoney(row.cell.invoicedTotal, currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      >
        <ChartContainer config={MONEY_CHART_CONFIG} className="aspect-auto h-full w-full">
          <BarChart accessibilityLayer data={rows} margin={{ left: 4, right: 4 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} />
            <YAxis
              width={52}
              tickLine={false}
              axisLine={false}
              tickFormatter={shortNumber}
              label={{ value: currency, angle: -90, position: "insideLeft", offset: 4 }}
            />
            <ChartTooltip
              cursor={false}
              content={<MoneyTooltip currency={currency} />}
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar
              dataKey="received"
              fill="var(--color-received)"
              radius={6}
              isAnimationActive={!reduceMotion}
            />
            <Bar
              dataKey="invoiced"
              fill="var(--color-invoiced)"
              radius={6}
              isAnimationActive={!reduceMotion}
            />
          </BarChart>
        </ChartContainer>
      </ChartFrame>
      {totals ? (
        <p className="text-sm tabular-nums">
          <span className="text-muted-foreground">Received</span>{" "}
          <span className="font-medium">{formatMoney(totals.received, currency)}</span>
          {" · "}
          <span className="text-muted-foreground">Invoiced</span>{" "}
          <span className="font-medium">{formatMoney(totals.invoiced, currency)}</span>{" "}
          <span className="text-muted-foreground">in {range} months</span>
        </p>
      ) : null}
    </div>
  );
}
