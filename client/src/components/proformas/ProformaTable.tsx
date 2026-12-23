"use client";

import Link from "next/link";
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
import { useInstantDay } from "@/hooks/useInstantDay";
import { formatDay } from "@/lib/deals";
import { proformaFor } from "@/lib/proformas";
import { cn } from "@/lib/utils";
import type { ProformaListItem, ProformaSort } from "@/types";

/**
 * The proformas list: one dense line per proforma. Number, due date, sent and created sort; the
 * total does not (it would mix currencies). A proforma's page opens from the number.
 */
export function ProformaTable({
  proformas,
  sort,
  onSort,
}: {
  proformas: ProformaListItem[];
  sort: ProformaSort;
  onSort: (next: ProformaSort) => void;
}) {
  const dayOf = useInstantDay();
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Proformas table"
      className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            <SortHead
              label="Number"
              sortKey="number"
              sort={sort}
              onSort={onSort}
              className={EDGE_START}
            />
            <TableHead className={HEAD}>Status</TableHead>
            <TableHead className={HEAD}>Company and deal</TableHead>
            <TableHead className={HEAD}>For</TableHead>
            <TableHead className={cn(HEAD, "text-end")}>Total</TableHead>
            <SortHead
              label="Due"
              sortKey="dueOn"
              sort={sort}
              onSort={onSort}
            />
            <SortHead
              label="Sent"
              sortKey="sentAt"
              sort={sort}
              onSort={onSort}
            />
            <TableHead className={cn(HEAD, EDGE_END)}>Assigned to</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {proformas.map((proforma) => (
            <TableRow
              key={proforma.id}
              className="h-12 border-border/60 hover:bg-muted/40"
            >
              <TableCell className={cn("py-0", EDGE_START)}>
                <Link
                  href={`/proformas/${proforma.id}`}
                  className="font-medium whitespace-nowrap tabular-nums underline-offset-4 hover:underline"
                >
                  {proforma.number}
                </Link>
              </TableCell>
              <TableCell className="py-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <ProformaStatusBadge
                    state={proforma.state}
                    testMode={proforma.testMode}
                  />
                </div>
              </TableCell>
              <TableCell className="py-1">
                <span
                  title={proforma.deal.accountName}
                  className="block max-w-64 truncate"
                >
                  {proforma.deal.accountName}
                </span>
                {proforma.deal.canOpen ? (
                  <Link
                    href={`/deals/${proforma.deal.id}`}
                    title={proforma.deal.title}
                    className="block max-w-64 truncate text-xs text-muted-foreground underline-offset-4 hover:underline"
                  >
                    {proforma.deal.title}
                  </Link>
                ) : (
                  <span
                    title={proforma.deal.title}
                    className="block max-w-64 truncate text-xs text-muted-foreground"
                  >
                    {proforma.deal.title}
                  </span>
                )}
              </TableCell>
              <TableCell className="py-0 whitespace-nowrap">
                {proformaFor(proforma)}
              </TableCell>
              <TableCell className="py-0 text-end">
                <MoneyValue
                  amount={proforma.total}
                  currency={proforma.currency}
                  interval="ONE_TIME"
                />
              </TableCell>
              <TableCell className="py-0 whitespace-nowrap">
                <time dateTime={proforma.dueOn}>{formatDay(proforma.dueOn)}</time>
              </TableCell>
              <TableCell className="py-0 whitespace-nowrap">
                {proforma.sentAt ? (
                  <time
                    dateTime={proforma.sentAt}
                    title={new Date(proforma.sentAt).toLocaleString()}
                  >
                    {dayOf(proforma.sentAt)}
                  </time>
                ) : (
                  <span className="text-muted-foreground">Not sent</span>
                )}
              </TableCell>
              <TableCell className={cn("py-0", EDGE_END)}>
                {proforma.deal.ownerName ? (
                  <span
                    title={proforma.deal.ownerName}
                    className="block max-w-40 truncate"
                  >
                    {proforma.deal.ownerName}
                  </span>
                ) : (
                  <NotSet />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
