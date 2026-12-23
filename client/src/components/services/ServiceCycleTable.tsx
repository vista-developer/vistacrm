"use client";

import Link from "next/link";
import { NotSet } from "@/components/common/DetailFields";
import {
  SortHead,
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { ServiceAssignee } from "@/components/services/ServiceAssignee";
import { ServiceCycleStatusBadge } from "@/components/services/ServiceCycleStatusBadge";
import { ServiceDueBadge } from "@/components/services/ServiceDueBadge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NO_CLIENT_ACCESS, servicePeriodLabel } from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type { ServiceCycleSort, ServiceWorkCard } from "@/types";

export type ServiceSortValue = ServiceCycleSort | `-${ServiceCycleSort}`;

/**
 * Service work as a dense list: one line per piece of work. Service, period, client, due and
 * who does it sort (when `sort` is given). The service name opens the side sheet, and so does a
 * click on the row. `compact` leaves out the client and the sort, for one client service's own list.
 */
export function ServiceCycleTable({
  items,
  sort,
  onSort,
  onOpen,
  compact = false,
}: {
  items: ServiceWorkCard[];
  sort?: ServiceSortValue;
  onSort?: (next: ServiceSortValue) => void;
  onOpen: (id: string) => void;
  compact?: boolean;
}) {
  const sortable = sort !== undefined && onSort !== undefined;
  const head = (label: string, key: ServiceCycleSort, className?: string) =>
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
      aria-label="Service work table"
      className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            {compact
              ? head("Period", "periodStart", EDGE_START)
              : head("Service", "service", EDGE_START)}
            {compact ? null : head("Period", "periodStart")}
            {compact ? null : head("Client", "client")}
            {head("Due", "dueDate")}
            <TableHead className={HEAD}>Status</TableHead>
            <TableHead className={HEAD}>Who does it</TableHead>
            <TableHead className={cn(HEAD, EDGE_END)}>Reference</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((work) => {
            const period = servicePeriodLabel(work.periodStart, work.periodEnd);
            return (
              <TableRow
                key={work.id}
                className="h-10 cursor-pointer border-border/60 hover:bg-muted/40"
                onClick={() => onOpen(work.id)}
              >
                <TableCell className={cn("py-1", EDGE_START)}>
                  <button
                    type="button"
                    title={compact ? period : work.service.name}
                    className="block max-w-56 truncate rounded-sm text-start font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Open ${work.service.name}, ${period}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(work.id);
                    }}
                  >
                    {compact ? period : work.service.name}
                  </button>
                </TableCell>
                {compact ? null : (
                  <TableCell className="py-1 whitespace-nowrap">{period}</TableCell>
                )}
                {compact ? null : (
                  <TableCell className="py-1">
                    {work.client.name ? (
                      <Link
                        href={`/clients/${work.client.id}`}
                        title={work.client.name}
                        className="block max-w-56 truncate underline-offset-4 hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {work.client.name}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground italic">
                        {NO_CLIENT_ACCESS}
                      </span>
                    )}
                  </TableCell>
                )}
                <TableCell className="py-1 whitespace-nowrap">
                  <ServiceDueBadge
                    dueDate={work.dueDate}
                    overdue={work.overdue}
                    status={work.status}
                  />
                </TableCell>
                <TableCell className="py-1">
                  <ServiceCycleStatusBadge status={work.status} />
                </TableCell>
                <TableCell className="py-1">
                  <ServiceAssignee person={work.assignee} className="max-w-44" />
                </TableCell>
                <TableCell className={cn("py-1", EDGE_END)}>
                  {work.referenceNumber ? (
                    <span className="tabular-nums">{work.referenceNumber}</span>
                  ) : (
                    <NotSet />
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
