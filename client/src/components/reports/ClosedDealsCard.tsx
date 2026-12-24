"use client";

import Link from "next/link";
import { ChartEmpty } from "@/components/dashboard/ChartFrame";
import { MoneyLines, type MoneyLine } from "@/components/dashboard/MoneyLines";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DEAL_LOST_REASON_LABEL } from "@/lib/deals";
import { cn } from "@/lib/utils";
import type { ReportMoneyLine, SalesReport } from "@/types";

type Closed = NonNullable<SalesReport["closedDeals"]>;

const linkClass =
  "inline-flex min-h-8 items-center rounded-md px-1 font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11";

function valueLines(rows: ReportMoneyLine[]): MoneyLine[] {
  return rows.map((row) => ({
    key: `${row.currency}:${row.billingInterval}`,
    currency: row.currency,
    interval: row.billingInterval,
    amount: row.value,
  }));
}

function Count({
  value,
  href,
  label,
}: {
  value: number;
  href: string | null;
  label: string;
}) {
  if (value === 0 || !href) {
    return <span className={value === 0 ? "text-muted-foreground" : "font-medium"}>{value}</span>;
  }
  return (
    <Link href={href} aria-label={`${value} ${label}`} className={linkClass}>
      {value}
    </Link>
  );
}

/**
 * Deals won and lost in the period (by the day they were closed): the won count with its value
 * per currency and billing period (never added across them), the lost count by reason, and one
 * row per staff member. Every count above zero opens the Deals list with "Closed between" and
 * the stage, owner and reason set; the list's total is the figure. `links` are built by the page
 * (null: plain text).
 */
export function ClosedDealsCard({
  data,
  showStaff,
  links,
}: {
  data: Closed;
  /** False for a reader whose reach is their own: one row would only repeat the totals. */
  showStaff: boolean;
  links: {
    won: (personId?: string) => string | null;
    lost: (personId?: string, reason?: string) => string | null;
  };
}) {
  if (data.won.deals === 0 && data.lost.deals === 0) {
    return <ChartEmpty>No deals won or lost in this period.</ChartEmpty>;
  }
  const wonLines = valueLines(data.won.byCurrency);
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <section aria-label="Deals won" className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">Won</h3>
          <p className="text-2xl font-semibold tabular-nums">
            <Count value={data.won.deals} href={links.won()} label="won deals" />
          </p>
          <MoneyLines lines={wonLines} emptyText="No amounts" showOneTime />
          {data.won.withoutAmount > 0 ? (
            <p className="text-xs text-muted-foreground">
              {data.won.withoutAmount} {data.won.withoutAmount === 1 ? "deal has" : "deals have"} no
              amount.
            </p>
          ) : null}
        </section>
        <section aria-label="Deals lost" className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">Lost</h3>
          <p className="text-2xl font-semibold tabular-nums">
            <Count value={data.lost.deals} href={links.lost()} label="lost deals" />
          </p>
          {data.lost.byReason.length > 0 ? (
            <ul className="flex flex-col divide-y divide-border/60" aria-label="Lost deals by reason">
              {data.lost.byReason.map((row) => (
                <li
                  key={row.reason ?? "none"}
                  className="flex items-center justify-between gap-3 py-1 text-sm"
                >
                  <span className="min-w-0 truncate">
                    {row.reason ? DEAL_LOST_REASON_LABEL[row.reason] : "No reason given"}
                  </span>
                  <Count
                    value={row.deals}
                    // The Deals list cannot filter "no reason", so that row is plain text.
                    href={row.reason ? links.lost(undefined, row.reason) : null}
                    label={`lost deals: ${row.reason ? DEAL_LOST_REASON_LABEL[row.reason] : "no reason given"}`}
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
      {showStaff && data.byOwner.length > 0 ? (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff</TableHead>
                <TableHead className="text-right">Won</TableHead>
                <TableHead className="text-right">Lost</TableHead>
                <TableHead className="text-right">Won value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.byOwner.map((row) => (
                <TableRow key={row.owner.id}>
                  <TableCell className="max-w-40 truncate font-medium">
                    {row.owner.name}
                    {row.owner.active ? null : (
                      <span className="font-normal text-muted-foreground"> (inactive)</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Count
                      value={row.won}
                      href={links.won(row.owner.id)}
                      label={`won deals for ${row.owner.name}`}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Count
                      value={row.lost}
                      href={links.lost(row.owner.id)}
                      label={`lost deals for ${row.owner.name}`}
                    />
                  </TableCell>
                  <TableCell className={cn("text-right")}>
                    <span className="flex justify-end">
                      <MoneyLines
                        lines={valueLines(row.wonByCurrency)}
                        emptyText="–"
                        showOneTime
                      />
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </div>
  );
}
