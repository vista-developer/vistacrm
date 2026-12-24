"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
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
import { ChartEmpty, ChartFrame } from "@/components/dashboard/ChartFrame";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { MONEY_CHART_CONFIG, MONEY_DOT } from "@/lib/chart-colors";
import { formatMoney } from "@/lib/money";
import type { DashboardMoneyCell } from "@/types";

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
export function monthEnd(key: string, today: string): string {
  const [year, month] = key.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const end = `${key}-${String(last).padStart(2, "0")}`;
  return end > today ? today : end;
}

/** Axis ticks only: 12000 becomes "12k". The tooltip and the table show the exact amounts. */
export function shortNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${+(value / 1_000_000).toFixed(1)}m`;
  if (abs >= 1_000) return `${+(value / 1_000).toFixed(1)}k`;
  return String(value);
}

/** A month as the chart and table name it; the current one says "so far". */
export function monthLongLabel(month: string, today: string): string {
  const current = month === today.slice(0, 7);
  return `${MONTH_LONG.format(monthDate(month))}${current ? ", so far" : ""}`;
}

export function monthShortLabel(month: string): string {
  return MONTH_SHORT.format(monthDate(month));
}

type Row = {
  month: string;
  label: string;
  longLabel: string;
  received: number;
  invoiced: number;
  cell: DashboardMoneyCell;
};

function rowsFor(
  months: { month: string; byCurrency: DashboardMoneyCell[] }[],
  currency: string,
  today: string,
): Row[] {
  return months.map((m) => {
    const cell: DashboardMoneyCell = m.byCurrency.find((c) => c.currency === currency) ?? {
      currency,
      received: "0",
      payments: 0,
      invoicedNet: "0",
      invoicedVat: "0",
      invoicedTotal: "0",
      invoices: 0,
    };
    return {
      month: m.month,
      label: monthShortLabel(m.month),
      longLabel: monthLongLabel(m.month, today),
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

export type MoneyBarsLinks = {
  /** The Payments received list for a month (`from` and `to` are the days of it to count). */
  received: (month: string, currency: string) => string | null;
  /** The Tax invoices list for a month; leave out where there is none. */
  invoiced?: (month: string, currency: string) => string | null;
};

/**
 * Money received and invoiced by month, one currency at a time (the amounts of two currencies are
 * never added or drawn on one axis). Received is gross money in; invoiced is net plus VAT of the
 * tax invoices, so gross is compared with gross. The months, and what each month's table cell
 * opens, come from the caller. The currency is chosen here unless the caller controls it.
 * `leading` sits beside the currency choice (the dashboard's 6 and 12 month switch); `footer`
 * sits under the chart. Used by the dashboard and the Money report.
 */
export function MoneyBars({
  months,
  currencies,
  companyCurrency,
  caption,
  linkFor,
  currency: controlled,
  onCurrencyChange,
  leading,
  footer,
  emptyText,
  idPrefix = "money-bars",
}: {
  months: { month: string; byCurrency: DashboardMoneyCell[] }[];
  currencies: string[];
  companyCurrency: string;
  /** Said above the chart, after the currency is known. */
  caption: (currency: string) => ReactNode;
  linkFor: MoneyBarsLinks;
  currency?: string;
  onCurrencyChange?: (currency: string) => void;
  leading?: ReactNode;
  footer?: (currency: string) => ReactNode;
  emptyText: string;
  idPrefix?: string;
}) {
  const today = useCompanyToday();
  const reduceMotion = usePrefersReducedMotion();
  const [picked, setPicked] = useState<string | null>(null);

  if (currencies.length === 0) return <ChartEmpty>{emptyText}</ChartEmpty>;
  const wanted = controlled ?? picked;
  const currency =
    wanted && currencies.includes(wanted)
      ? wanted
      : currencies.includes(companyCurrency)
        ? companyCurrency
        : currencies[0];
  const choose = onCurrencyChange ?? setPicked;
  const rows = rowsFor(months, currency, today);

  return (
    <div className="flex flex-col gap-3">
      {leading || currencies.length > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {leading ?? <span />}
          {currencies.length > 1 ? (
            <div className="flex items-center gap-2">
              <label htmlFor={`${idPrefix}-currency`} className="text-sm text-muted-foreground">
                Currency
              </label>
              <OptionSelect
                id={`${idPrefix}-currency`}
                className="w-28 max-md:h-11"
                value={currency}
                options={currencies.map((code) => ({ value: code, label: code }))}
                onChange={choose}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      <ChartFrame
        tableLabel="money received and invoiced by month"
        caption={caption(currency)}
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
                {rows.map((row) => {
                  const receivedHref =
                    visible && row.cell.payments > 0
                      ? linkFor.received(row.month, currency)
                      : null;
                  const invoicedHref =
                    visible && row.cell.invoices > 0 && linkFor.invoiced
                      ? linkFor.invoiced(row.month, currency)
                      : null;
                  return (
                    <TableRow key={row.month}>
                      <TableCell>{row.longLabel}</TableCell>
                      <TableCell className="text-end tabular-nums">
                        {receivedHref ? (
                          <Link href={receivedHref} className="underline underline-offset-4">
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
                        {invoicedHref ? (
                          <Link href={invoicedHref} className="underline underline-offset-4">
                            {formatMoney(row.cell.invoicedTotal, currency)}
                          </Link>
                        ) : (
                          formatMoney(row.cell.invoicedTotal, currency)
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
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
            <ChartTooltip cursor={false} content={<MoneyTooltip currency={currency} />} />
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
      {footer ? footer(currency) : null}
    </div>
  );
}
