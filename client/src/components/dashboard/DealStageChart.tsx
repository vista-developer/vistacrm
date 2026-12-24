"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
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
import { MoneyLines, type MoneyLine } from "@/components/dashboard/MoneyLines";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import {
  ACCENT_DOT,
  ACCENT_VAR,
  DEAL_CHART_CONFIG,
  stageAccent,
} from "@/lib/chart-colors";
import { cn } from "@/lib/utils";
import { dashboardLinks } from "@/lib/dashboard";
import type { DashboardStageSummary } from "@/types";

/** What the chart needs of a pipeline: the dashboard's and the Sales report's both fit. */
type Pipeline = {
  openDeals: number;
  withoutAmount: number;
  byStage: DashboardStageSummary[];
};

function lines(
  rows: DashboardStageSummary["byCurrency"],
  field: "value" | "weighted",
): MoneyLine[] {
  return rows.map((row) => ({
    key: `${row.currency}:${row.billingInterval}`,
    currency: row.currency,
    interval: row.billingInterval,
    amount: row[field],
  }));
}

/**
 * Open deals by stage, in pipeline order. The bars are counts, because the money in one stage
 * mixes currencies and billing periods; the table gives the money line by line. It uses the
 * dashboard's own data (no extra request).
 */
export function DealStageChart({
  pipeline,
  ownerIds,
  caption = "Open deals by stage. Bars count deals.",
  links = true,
}: {
  pipeline: Pipeline;
  /** Owner ids every stage link must carry (a report narrower than its list). */
  ownerIds?: string[] | null;
  caption?: string;
  /** False: stage names are plain text (a report that cannot open an exact list). */
  links?: boolean;
}) {
  const reduceMotion = usePrefersReducedMotion();
  if (pipeline.openDeals === 0 && pipeline.byStage.every((s) => s.deals === 0)) {
    return <ChartEmpty>No open deals.</ChartEmpty>;
  }
  // Each stage has its own colour; Awaiting payment is always amber. The colour only decorates:
  // the stage name, the count and the table say everything.
  let plain = 0;
  const accents = pipeline.byStage.map((s) =>
    stageAccent(s.stage.awaitingPayment ? 0 : plain++, s.stage.awaitingPayment),
  );
  const rows = pipeline.byStage.map((s, i) => ({
    id: s.stage.id,
    name: s.stage.name,
    deals: s.deals,
    fill: ACCENT_VAR[accents[i]],
  }));
  return (
    <ChartFrame
      tableLabel="open deals by stage"
      caption={
        <>
          {caption}
          {pipeline.withoutAmount > 0
            ? ` ${pipeline.withoutAmount} ${pipeline.withoutAmount === 1 ? "deal has" : "deals have"} no amount.`
            : ""}
        </>
      }
      table={(visible) => (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Stage</TableHead>
                <TableHead className="text-end">Deals</TableHead>
                <TableHead className="text-end">Value</TableHead>
                <TableHead className="text-end">Weighted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pipeline.byStage.map((s, i) => (
                <TableRow key={s.stage.id}>
                  <TableCell>
                    <span
                      aria-hidden
                      className={cn("me-2 inline-block size-2.5 rounded-full", ACCENT_DOT[accents[i]])}
                    />
                    {visible && links ? (
                      <Link
                        href={dashboardLinks.deals(
                          [s.stage.id],
                          ownerIds && ownerIds.length > 0 ? ownerIds.join(",") : undefined,
                        )}
                        className="underline underline-offset-4"
                      >
                        {s.stage.name}
                      </Link>
                    ) : (
                      s.stage.name
                    )}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{s.deals}</TableCell>
                  <TableCell className="text-end">
                    <span className="flex justify-end">
                      <MoneyLines
                        lines={lines(s.byCurrency, "value")}
                        emptyText="No amounts"
                        showOneTime
                      />
                    </span>
                  </TableCell>
                  <TableCell className="text-end">
                    <span className="flex justify-end">
                      <MoneyLines
                        lines={lines(s.byCurrency, "weighted")}
                        emptyText="No amounts"
                        showOneTime
                      />
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    >
      <ChartContainer config={DEAL_CHART_CONFIG} className="aspect-auto h-full w-full">
        <BarChart
          accessibilityLayer
          layout="vertical"
          data={rows}
          margin={{ left: 4, right: 28 }}
        >
          <CartesianGrid horizontal={false} />
          <YAxis
            dataKey="name"
            type="category"
            width={96}
            tickLine={false}
            axisLine={false}
          />
          <XAxis type="number" allowDecimals={false} hide />
          <ChartTooltip
            cursor={false}
            content={<ChartTooltipContent hideLabel />}
          />
          <Bar
            dataKey="deals"
            radius={6}
            isAnimationActive={!reduceMotion}
          >
            <LabelList dataKey="deals" position="right" className="fill-foreground" />
          </Bar>
        </BarChart>
      </ChartContainer>
    </ChartFrame>
  );
}
