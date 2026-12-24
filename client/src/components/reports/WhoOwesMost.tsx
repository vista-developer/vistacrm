"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { ChartEmpty } from "@/components/dashboard/ChartFrame";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { hasAmount, LATE_TEXT_CLASS } from "@/lib/dashboard";
import { shortDay } from "@/lib/engagements";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { MoneyReport } from "@/types";

type Owing = MoneyReport["receivables"]["topOwing"][number];

/**
 * The companies that owe most, for one currency: the late amount first (with the word "late" and
 * an icon), then everything still to pay. A row opens that company's unpaid bills in the same
 * currency, whose total is the row's still-to-pay amount.
 */
export function WhoOwesMost({
  group,
  currency,
  hrefFor,
}: {
  group: Owing | undefined;
  currency: string;
  hrefFor: (clientId: string, currency: string) => string | null;
}) {
  if (!group || group.rows.length === 0) return <ChartEmpty>Nobody owes anything.</ChartEmpty>;
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Company</TableHead>
            <TableHead className="text-end">Late</TableHead>
            <TableHead className="text-end">Still to pay</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {group.rows.map((row) => {
            const late = hasAmount(row.late);
            const name = row.client.name ?? "Hidden company";
            const href = hrefFor(row.client.id, currency);
            return (
              <TableRow key={row.client.id}>
                <TableCell className="max-w-48">
                  {href ? (
                    <Link
                      href={href}
                      className="inline-flex min-h-8 max-w-full items-center truncate font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11"
                    >
                      {name}
                      <span className="sr-only">
                        , {row.periods} {row.periods === 1 ? "bill" : "bills"} still to pay
                      </span>
                    </Link>
                  ) : (
                    <span className="block truncate font-medium">{name}</span>
                  )}
                  {late && row.oldestLateDueDate ? (
                    <span className="block text-xs text-muted-foreground">
                      Oldest due {shortDay(row.oldestLateDueDate)}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className={cn("text-end tabular-nums", late && LATE_TEXT_CLASS)}>
                  {late ? (
                    <span className="inline-flex items-center justify-end gap-1">
                      <HugeiconsIcon
                        icon={Alert02Icon}
                        strokeWidth={2}
                        className="size-3.5 shrink-0"
                        aria-hidden
                      />
                      {formatMoney(row.late, currency)} late
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Nothing late</span>
                  )}
                </TableCell>
                <TableCell className="text-end font-medium tabular-nums">
                  {formatMoney(row.outstanding, currency)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
