"use client";

import Link from "next/link";
import { BillingCycleStatusBadge } from "@/components/billing/BillingCycleStatusBadge";
import { NotSet } from "@/components/common/DetailFields";
import { MoneyValue } from "@/components/common/MoneyValue";
import {
  SortHead,
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { ProformaStatusBadge } from "@/components/proformas/ProformaStatusBadge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { periodText } from "@/lib/billing";
import { shortDay } from "@/lib/engagements";
import { cn } from "@/lib/utils";
import type { BillingCycleRow, BillingCycleSort } from "@/types";

export type BillingSortValue = BillingCycleSort | `-${BillingCycleSort}`;

/**
 * Billing periods: one dense line per period. Due date, amount, still to pay and client sort (when
 * `sort` is given). The period opens its sheet. Amounts are right-aligned with the currency.
 */
export function BillingCycleTable({
  cycles,
  sort,
  onSort,
  onOpen,
  hideClient = false,
}: {
  cycles: BillingCycleRow[];
  sort?: BillingSortValue;
  onSort?: (next: BillingSortValue) => void;
  onOpen: (id: string) => void;
  hideClient?: boolean;
}) {
  const sortable = sort !== undefined && onSort !== undefined;
  const head = (label: string, key: BillingCycleSort, className?: string) =>
    sortable ? (
      <SortHead
        label={label}
        sortKey={key}
        sort={sort}
        onSort={onSort}
        className={className}
      />
    ) : (
      <TableHead className={cn(HEAD, className)}>{label}</TableHead>
    );
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Billing periods table"
      className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            {hideClient ? (
              <TableHead className={cn(HEAD, EDGE_START)}>Period</TableHead>
            ) : (
              <>
                {head("Client", "company", EDGE_START)}
                <TableHead className={HEAD}>Period</TableHead>
              </>
            )}
            {head("Due", "dueDate")}
            {head("Amount", "amount", "text-end")}
            <TableHead className={cn(HEAD, "text-end")}>Paid</TableHead>
            {head("Still to pay", "outstanding", "text-end")}
            <TableHead className={HEAD}>Status</TableHead>
            <TableHead className={HEAD}>Proforma</TableHead>
            <TableHead className={HEAD}>Tax invoice</TableHead>
            {hideClient ? null : (
              <TableHead className={cn(HEAD, EDGE_END)}>Assigned to</TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {cycles.map((cycle) => (
            <TableRow
              key={cycle.id}
              className="h-12 cursor-pointer border-border/60 hover:bg-muted/40"
              onClick={() => onOpen(cycle.id)}
            >
              {hideClient ? null : (
                <TableCell className={cn("py-1", EDGE_START)}>
                  <Link
                    href={`/clients/${cycle.client.id}`}
                    title={cycle.client.name}
                    className="block max-w-56 truncate font-medium underline-offset-4 hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {cycle.client.name}
                  </Link>
                  <span
                    title={cycle.deal.title}
                    className="block max-w-56 truncate text-xs text-muted-foreground"
                  >
                    {cycle.deal.title}
                  </span>
                </TableCell>
              )}
              <TableCell
                className={cn("py-0 whitespace-nowrap", hideClient && EDGE_START)}
              >
                <button
                  type="button"
                  className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Open period ${periodText(cycle.periodStart, cycle.periodEnd)}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(cycle.id);
                  }}
                >
                  {periodText(cycle.periodStart, cycle.periodEnd)}
                </button>
              </TableCell>
              <TableCell className="py-0 whitespace-nowrap">
                <time dateTime={cycle.dueDate}>{shortDay(cycle.dueDate)}</time>
              </TableCell>
              <TableCell className="py-0 text-end">
                <MoneyValue
                  amount={cycle.amount}
                  currency={cycle.currency}
                  interval="ONE_TIME"
                />
              </TableCell>
              <TableCell className="py-0 text-end">
                <MoneyValue
                  amount={cycle.paidAmount}
                  currency={cycle.currency}
                  interval="ONE_TIME"
                />
              </TableCell>
              <TableCell className="py-0 text-end">
                <MoneyValue
                  amount={cycle.outstanding}
                  currency={cycle.currency}
                  interval="ONE_TIME"
                />
              </TableCell>
              <TableCell className="py-1">
                <BillingCycleStatusBadge
                  status={cycle.status}
                  overdue={cycle.overdue}
                />
              </TableCell>
              <TableCell className="py-1">
                {cycle.proforma ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    {cycle.proforma.id ? (
                      <Link
                        href={`/proformas/${cycle.proforma.id}`}
                        className="whitespace-nowrap tabular-nums underline-offset-4 hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {cycle.proforma.number}
                      </Link>
                    ) : (
                      <span className="whitespace-nowrap tabular-nums">
                        {cycle.proforma.number}
                      </span>
                    )}
                    <ProformaStatusBadge state={cycle.proforma.state} />
                  </span>
                ) : (
                  <span className="text-muted-foreground">None</span>
                )}
              </TableCell>
              <TableCell
                className={cn("py-0 whitespace-nowrap", hideClient && EDGE_END)}
              >
                {cycle.taxInvoices.latestNumber ? (
                  <span className="tabular-nums">
                    {cycle.taxInvoices.latestNumber}
                    {cycle.taxInvoices.count > 1
                      ? ` +${cycle.taxInvoices.count - 1}`
                      : ""}
                  </span>
                ) : (
                  <span className="text-muted-foreground">None</span>
                )}
              </TableCell>
              {hideClient ? null : (
                <TableCell className={cn("py-0", EDGE_END)}>
                  {cycle.deal.owner.name ? (
                    <span
                      title={cycle.deal.owner.name}
                      className="block max-w-40 truncate"
                    >
                      {cycle.deal.owner.name}
                    </span>
                  ) : (
                    <NotSet />
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
