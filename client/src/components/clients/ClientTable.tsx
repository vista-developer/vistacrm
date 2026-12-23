"use client";

import Link from "next/link";
import { format } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
  TableHead,
} from "@/components/ui/table";
import { ClientStatusBadge } from "@/components/clients/ClientStatusBadge";
import { MoneyValue } from "@/components/common/MoneyValue";
import {
  SortHead,
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { shortDay } from "@/lib/engagements";
import { cn } from "@/lib/utils";
import type { ClientListItem, ClientSort } from "@/types";

export const CLIENT_COLUMNS = [
  { key: "status", label: "Status" },
  { key: "billing", label: "Billing" },
  { key: "startDate", label: "Starts" },
  { key: "owner", label: "Assigned to" },
  { key: "createdAt", label: "Set up on" },
] as const;

export type ClientColumnKey = (typeof CLIENT_COLUMNS)[number]["key"];
export const CLIENT_COLUMN_KEYS = CLIENT_COLUMNS.map((c) => c.key);

/** Dense list of clients. The Billing column only shows for readers who may see billing. */
export function ClientTable({
  clients,
  sort,
  onSort,
  isVisible,
  showBilling,
}: {
  clients: ClientListItem[];
  sort: ClientSort;
  onSort: (next: ClientSort) => void;
  isVisible: (key: ClientColumnKey) => boolean;
  showBilling: boolean;
}) {
  const billingShown = showBilling && isVisible("billing");
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Clients table"
      className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            <SortHead
              label="Name"
              sortKey="name"
              sort={sort}
              onSort={onSort}
              className={EDGE_START}
            />
            {isVisible("status") ? (
              <TableHead className={HEAD}>Status</TableHead>
            ) : null}
            {billingShown ? (
              <TableHead className={cn(HEAD, "text-end")}>Billing</TableHead>
            ) : null}
            {isVisible("startDate") ? (
              <SortHead
                label="Starts"
                sortKey="startDate"
                sort={sort}
                onSort={onSort}
              />
            ) : null}
            {isVisible("owner") ? (
              <TableHead className={HEAD}>Assigned to</TableHead>
            ) : null}
            {isVisible("createdAt") ? (
              <SortHead
                label="Set up on"
                sortKey="createdAt"
                sort={sort}
                onSort={onSort}
                className={EDGE_END}
              />
            ) : (
              <TableHead className={cn(HEAD, EDGE_END)}>
                <span className="sr-only">Open</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {clients.map((client) => (
            <TableRow
              key={client.id}
              className="h-11 border-border/60 hover:bg-muted/40"
            >
              <TableCell className={cn("py-0", EDGE_START)}>
                <Link
                  href={`/clients/${client.id}`}
                  title={client.name}
                  className="block max-w-64 truncate font-medium underline-offset-4 hover:underline"
                >
                  {client.name}
                </Link>
              </TableCell>
              {isVisible("status") ? (
                <TableCell className="py-0">
                  <ClientStatusBadge status={client.status} />
                </TableCell>
              ) : null}
              {billingShown ? (
                <TableCell className="py-0 text-end">
                  {client.billing ? (
                    <>
                      <MoneyValue
                        amount={client.billing.amount}
                        currency={client.billing.currency}
                        interval={client.billing.billingInterval}
                      />
                      {client.billing.more > 0 ? (
                        <span className="ms-1 text-muted-foreground">
                          +{client.billing.more} more
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-muted-foreground">Not set</span>
                  )}
                </TableCell>
              ) : null}
              {isVisible("startDate") ? (
                <TableCell className="py-0 whitespace-nowrap">
                  {client.startDate ? (
                    <time dateTime={client.startDate}>
                      {shortDay(client.startDate)}
                    </time>
                  ) : (
                    <span className="text-muted-foreground">Not set</span>
                  )}
                </TableCell>
              ) : null}
              {isVisible("owner") ? (
                <TableCell className="py-0">
                  <span
                    className="block max-w-40 truncate"
                    title={client.owner.name}
                  >
                    {client.owner.name}
                  </span>
                </TableCell>
              ) : null}
              {isVisible("createdAt") ? (
                <TableCell className={cn("py-0 whitespace-nowrap", EDGE_END)}>
                  <time dateTime={client.createdAt}>
                    {format(new Date(client.createdAt), "d MMM yyyy")}
                  </time>
                </TableCell>
              ) : (
                <TableCell className={cn("py-0", EDGE_END)} />
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
