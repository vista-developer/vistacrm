"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChartEmpty, ChartFrame } from "@/components/dashboard/ChartFrame";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useMinWidth } from "@/hooks/useMinWidth";
import { AGEING_BUCKET_VAR, AGEING_CHART_CONFIG } from "@/lib/chart-colors";
import { LATE_TEXT_CLASS } from "@/lib/dashboard";
import { formatMoney } from "@/lib/money";
import { AGEING_BUCKET_LABEL, AGEING_ORDER } from "@/lib/reports";
import { cn } from "@/lib/utils";
import type { AgeingBucket, MoneyReport } from "@/types";

type Group = MoneyReport["receivables"]["byCurrency"][number];

const bills = (n: number) => `${n} ${n === 1 ? "bill" : "bills"}`;

/**
 * Receivables ageing today, for one currency: one horizontal bar per bucket (not due yet, then
 * 1 to 30, 31 to 60, 61 to 90 and over 90 days late). Not due yet is emerald, every late bucket
 * coral; the words in the table below say the same. Each bar is labelled with its amount and the
 * number of bills. The bar length is only a picture (drawn from the amount as sent); the table
 * prints the exact strings and each row opens the bills in that bucket.
 */
export function AgeingChart({
  group,
  linkFor,
}: {
  group: Group | undefined;
  linkFor: (bucket: AgeingBucket, currency: string) => string | null;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const wide = useMinWidth(640);
  if (!group || group.periods === 0) {
    return <ChartEmpty>Nobody owes anything.</ChartEmpty>;
  }
  const { currency } = group;
  const ordered = AGEING_ORDER.map((bucket) => ({
    bucket,
    cell: group.buckets.find((b) => b.bucket === bucket) ?? { bucket, amount: "0", periods: 0 },
  }));
  const rows = ordered.map(({ bucket, cell }) => ({
    bucket,
    name: AGEING_BUCKET_LABEL[bucket],
    amount: Number(cell.amount),
    label: `${formatMoney(cell.amount, currency)} · ${bills(cell.periods)}`,
    fill: AGEING_BUCKET_VAR[bucket],
  }));
  return (
    <div className="flex flex-col gap-3">
      <ChartFrame
        caption={`What is still to pay today in ${currency}, by how late it is. Coral bars are late.`}
      >
        <ChartContainer config={AGEING_CHART_CONFIG} className="aspect-auto h-full w-full">
          <BarChart
            accessibilityLayer
            layout="vertical"
            data={rows}
            margin={{ left: 4, right: wide ? 150 : 8 }}
          >
            <CartesianGrid horizontal={false} />
            <YAxis
              dataKey="name"
              type="category"
              width={wide ? 112 : 96}
              tickLine={false}
              axisLine={false}
            />
            <XAxis type="number" hide />
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent hideLabel nameKey="name" />}
            />
            <Bar dataKey="amount" radius={6} isAnimationActive={!reduceMotion}>
              {wide ? (
                <LabelList
                  dataKey="label"
                  position="right"
                  className="fill-foreground text-xs"
                />
              ) : null}
            </Bar>
          </BarChart>
        </ChartContainer>
      </ChartFrame>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>How late</TableHead>
              <TableHead className="text-end">Bills</TableHead>
              <TableHead className="text-end">Still to pay</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ordered.map(({ bucket, cell }) => {
              const href = cell.periods > 0 ? linkFor(bucket, currency) : null;
              const late = bucket !== "NOT_DUE" && cell.periods > 0;
              const name = AGEING_BUCKET_LABEL[bucket];
              return (
                <TableRow key={bucket}>
                  <TableCell className={cn(late && LATE_TEXT_CLASS)}>
                    {href ? (
                      <Link
                        href={href}
                        aria-label={`${name}: ${bills(cell.periods)}, ${formatMoney(cell.amount, currency)} still to pay`}
                        className="inline-flex min-h-8 items-center underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11"
                      >
                        {name}
                      </Link>
                    ) : (
                      name
                    )}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{cell.periods}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatMoney(cell.amount, currency)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
