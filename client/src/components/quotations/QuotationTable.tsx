"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Clock01Icon } from "@hugeicons/core-free-icons";
import { NotSet } from "@/components/common/DetailFields";
import { MoneyValue } from "@/components/common/MoneyValue";
import {
  SortHead,
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { DocumentStatusBadge } from "@/components/quotations/DocumentStatusBadge";
import { PaymentStatusBadge } from "@/components/quotations/PaymentStatusBadge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useInstantDay } from "@/hooks/useInstantDay";
import { formatDay } from "@/lib/deals";
import { daysBetween, relativeDays, versionLabel } from "@/lib/quotations";
import { cn } from "@/lib/utils";
import type { QuotationListItem, QuotationSort } from "@/types";

/** How close a sent quotation's valid-until date gets a "in 2 days" note. */
const SOON_DAYS = 7;

/**
 * The quotations list: one dense line per quotation. Number, valid-until, sent and created sort;
 * the total does not (it would mix currencies). A quotation's page opens from the number.
 */
export function QuotationTable({
  quotations,
  sort,
  onSort,
}: {
  quotations: QuotationListItem[];
  sort: QuotationSort;
  onSort: (next: QuotationSort) => void;
}) {
  const today = useCompanyToday();
  const dayOf = useInstantDay();
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Quotations table"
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
            <TableHead className={HEAD}>Deal</TableHead>
            <TableHead className={cn(HEAD, "text-end")}>Total</TableHead>
            <SortHead
              label="Valid until"
              sortKey="validUntil"
              sort={sort}
              onSort={onSort}
            />
            <SortHead
              label="Sent"
              sortKey="sentAt"
              sort={sort}
              onSort={onSort}
            />
            <TableHead className={HEAD}>Assigned to</TableHead>
            <SortHead
              label="Created"
              sortKey="createdAt"
              sort={sort}
              onSort={onSort}
              className={EDGE_END}
            />
          </TableRow>
        </TableHeader>
        <TableBody>
          {quotations.map((quotation) => {
            const label = versionLabel(quotation.number, quotation.version);
            const days = daysBetween(today, quotation.validUntil);
            const soon =
              quotation.status === "SENT" && days >= 0 && days <= SOON_DAYS;
            return (
              <TableRow
                key={quotation.id}
                className="h-12 border-border/60 hover:bg-muted/40"
              >
                <TableCell className={cn("py-0", EDGE_START)}>
                  <Link
                    href={`/quotations/${quotation.id}`}
                    className="font-medium whitespace-nowrap tabular-nums underline-offset-4 hover:underline"
                  >
                    {label}
                  </Link>
                </TableCell>
                <TableCell className="py-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <DocumentStatusBadge status={quotation.status} />
                    <PaymentStatusBadge payment={quotation.payment} />
                  </div>
                </TableCell>
                <TableCell className="py-1">
                  {quotation.deal.canOpen ? (
                    <Link
                      href={`/deals/${quotation.deal.id}`}
                      title={quotation.deal.title}
                      className="block max-w-64 truncate underline-offset-4 hover:underline"
                    >
                      {quotation.deal.title}
                    </Link>
                  ) : (
                    <span
                      title={quotation.deal.title}
                      className="block max-w-64 truncate"
                    >
                      {quotation.deal.title}
                    </span>
                  )}
                  <span
                    title={quotation.deal.accountName}
                    className="block max-w-64 truncate text-xs text-muted-foreground"
                  >
                    {quotation.deal.accountName}
                  </span>
                </TableCell>
                <TableCell className="py-0 text-end">
                  <MoneyValue
                    amount={quotation.total}
                    currency={quotation.currency}
                    interval={quotation.billingInterval}
                  />
                </TableCell>
                <TableCell className="py-0 whitespace-nowrap">
                  <time dateTime={quotation.validUntil}>
                    {formatDay(quotation.validUntil)}
                  </time>
                  {soon ? (
                    <span className="ms-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <HugeiconsIcon
                        icon={Clock01Icon}
                        strokeWidth={2}
                        aria-hidden
                        className="size-3"
                      />
                      {relativeDays(today, quotation.validUntil)}
                    </span>
                  ) : null}
                  {quotation.status === "EXPIRED" ? (
                    <span className="ms-1.5 inline-flex items-center gap-1 text-xs font-medium text-destructive">
                      <HugeiconsIcon
                        icon={Clock01Icon}
                        strokeWidth={2}
                        aria-hidden
                        className="size-3"
                      />
                      Expired
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="py-0 whitespace-nowrap">
                  {quotation.sentAt ? (
                    <time
                      dateTime={quotation.sentAt}
                      title={new Date(quotation.sentAt).toLocaleString()}
                    >
                      {dayOf(quotation.sentAt)}
                    </time>
                  ) : (
                    <span className="text-muted-foreground">Not sent</span>
                  )}
                </TableCell>
                <TableCell className="py-0">
                  {quotation.deal.ownerName ? (
                    <span
                      title={quotation.deal.ownerName}
                      className="block max-w-40 truncate"
                    >
                      {quotation.deal.ownerName}
                    </span>
                  ) : (
                    <NotSet />
                  )}
                </TableCell>
                <TableCell className={cn("py-0 whitespace-nowrap", EDGE_END)}>
                  <time
                    dateTime={quotation.createdAt}
                    title={new Date(quotation.createdAt).toLocaleString()}
                  >
                    {dayOf(quotation.createdAt)}
                  </time>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
