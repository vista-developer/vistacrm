"use client";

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
import { ChartEmpty, ChartFrame } from "@/components/dashboard/ChartFrame";
import { monthLongLabel, monthShortLabel } from "@/components/dashboard/MoneyBars";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { SERVICE_OUTCOME_CONFIG, SERVICE_OUTCOME_DOT } from "@/lib/chart-colors";
import type { ServiceOutcome, ServiceOutcomeCounts } from "@/types";

type Month = { month: string } & ServiceOutcomeCounts;

const rate = (value: number | null) => (value === null ? "no rate yet" : `${value}% on time`);

function OutcomeTooltip({
  active,
  payload,
  today,
}: {
  active?: boolean;
  payload?: { payload: Month }[];
  today: string;
}) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const lines: { key: keyof typeof SERVICE_OUTCOME_CONFIG; value: number }[] = [
    { key: "onTime", value: row.onTime },
    { key: "doneLate", value: row.doneLate },
    { key: "lateNow", value: row.lateNow },
    { key: "open", value: row.open },
    { key: "skipped", value: row.skipped },
  ];
  return (
    <div className="grid min-w-44 gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium">{monthLongLabel(row.month, today)}</div>
      {lines.map((line) => (
        <div key={line.key} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className={`size-2.5 rounded-[2px] ${SERVICE_OUTCOME_DOT[line.key]}`} />
            {SERVICE_OUTCOME_CONFIG[line.key].label}
          </span>
          <span className="font-medium tabular-nums">{line.value}</span>
        </div>
      ))}
      <div className="text-muted-foreground tabular-nums">
        {row.due} due, {rate(row.onTimeRate)}
      </div>
    </div>
  );
}

const COLUMNS: { key: keyof typeof SERVICE_OUTCOME_CONFIG; outcome: ServiceOutcome }[] = [
  { key: "onTime", outcome: "ON_TIME" },
  { key: "doneLate", outcome: "DONE_LATE" },
  { key: "lateNow", outcome: "LATE_NOW" },
  { key: "open", outcome: "OPEN" },
  { key: "skipped", outcome: "SKIPPED" },
];

/**
 * Work by the month it was due, as stacked bars of what became of it: on time, done late, late
 * now, still open and skipped. The legend says it in words, the tooltip adds the on-time rate,
 * and "Show as table" gives the counts, each one opening its work in that month.
 */
export function ServiceWorkChart({
  months,
  linkFor,
}: {
  months: Month[];
  linkFor: (month: string, outcome?: ServiceOutcome) => string | null;
}) {
  const today = useCompanyToday();
  const reduceMotion = usePrefersReducedMotion();
  if (months.every((m) => m.due === 0)) {
    return <ChartEmpty>No service work due in this period.</ChartEmpty>;
  }
  const rows = months.map((m) => ({ ...m, label: monthShortLabel(m.month) }));
  return (
    <ChartFrame
      tableLabel="service work by month"
      caption="Service work by the month it was due. The last bar is the month so far when the period reaches today."
      table={(visible) => (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-end">Due</TableHead>
                {COLUMNS.map((c) => (
                  <TableHead key={c.key} className="text-end">
                    {SERVICE_OUTCOME_CONFIG[c.key].label}
                  </TableHead>
                ))}
                <TableHead className="text-end">On-time rate</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {months.map((m) => {
                const dueHref = visible && m.due > 0 ? linkFor(m.month) : null;
                return (
                  <TableRow key={m.month}>
                    <TableCell>{monthLongLabel(m.month, today)}</TableCell>
                    <TableCell className="text-end tabular-nums">
                      {dueHref ? (
                        <Link href={dueHref} className="underline underline-offset-4">
                          {m.due}
                        </Link>
                      ) : (
                        m.due
                      )}
                    </TableCell>
                    {COLUMNS.map((c) => {
                      const href = visible && m[c.key] > 0 ? linkFor(m.month, c.outcome) : null;
                      return (
                        <TableCell key={c.key} className="text-end tabular-nums">
                          {href ? (
                            <Link href={href} className="underline underline-offset-4">
                              {m[c.key]}
                            </Link>
                          ) : (
                            m[c.key]
                          )}
                        </TableCell>
                      );
                    })}
                    <TableCell className="text-end tabular-nums">
                      {m.onTimeRate === null ? "–" : `${m.onTimeRate}%`}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    >
      <ChartContainer config={SERVICE_OUTCOME_CONFIG} className="aspect-auto h-full w-full">
        <BarChart accessibilityLayer data={rows} margin={{ left: 4, right: 4 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} />
          <YAxis width={36} tickLine={false} axisLine={false} allowDecimals={false} />
          <ChartTooltip cursor={false} content={<OutcomeTooltip today={today} />} />
          <ChartLegend content={<ChartLegendContent />} />
          {COLUMNS.map((c, index) => (
            <Bar
              key={c.key}
              dataKey={c.key}
              stackId="work"
              fill={`var(--color-${c.key})`}
              radius={index === COLUMNS.length - 1 ? [6, 6, 0, 0] : 0}
              isAnimationActive={!reduceMotion}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </ChartFrame>
  );
}
