"use client";

import { useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ClientServiceStatusBadge } from "@/components/services/ClientServiceStatusBadge";
import { NO_ASSIGNEE_VALUE, NO_CLIENT_ACCESS } from "@/lib/service-work";
import {
  useGetServiceWorkSummaryQuery,
  useListClientServicesQuery,
} from "@/store/api/clientServicesApi";
import type { ServiceWorkFilterParams } from "@/types";

function Unassigned({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data, isLoading, isError, isFetching, refetch } =
    useListClientServicesQuery(
      {
        assigneeIds: NO_ASSIGNEE_VALUE,
        statuses: "WAITING,ACTIVE",
        limit: 25,
      },
      { skip: !open },
    );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Services with no one assigned</DialogTitle>
          <DialogDescription>
            Work is planned only once someone is assigned. Open the client and
            choose who does it.
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div
            aria-busy="true"
            aria-label="Loading services"
            className="grid gap-2"
          >
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : isError || !data ? (
          <div className="grid justify-items-start gap-2">
            <p role="alert" className="text-sm text-destructive">
              The services could not be loaded.
            </p>
            <Button
              className="max-md:h-11"
              type="button"
              variant="outline"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </div>
        ) : (
          <ul className="grid max-h-[50svh] divide-y divide-border/60 overflow-y-auto">
            {data.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
              >
                <span className="grid min-w-0">
                  <span className="truncate font-medium">
                    {item.service.name}
                  </span>
                  {item.client.name ? (
                    <Link
                      href={`/clients/${item.client.id}`}
                      className="truncate text-xs text-muted-foreground underline-offset-4 hover:underline"
                    >
                      {item.client.name}
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground italic">
                      {NO_CLIENT_ACCESS}
                    </span>
                  )}
                </span>
                {item.status === "ACTIVE" ? null : (
                  <ClientServiceStatusBadge status={item.status} />
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * One calm line under the toolbar: "4 overdue · 9 due in the next 7 days · 31 open". Overdue is in
 * destructive text with an icon. When some services have no one assigned (admins only, the server
 * sends null otherwise) that is a button that lists them.
 */
export function ServiceWorkSummaryLine({
  filters,
}: {
  filters: ServiceWorkFilterParams;
}) {
  const [listOpen, setListOpen] = useState(false);
  const { data, isLoading, isError } = useGetServiceWorkSummaryQuery(filters);

  if (isLoading) {
    return (
      <div className="px-4 py-2 lg:px-6" aria-busy="true" aria-label="Loading summary">
        <Skeleton className="h-5 w-72 max-w-full" />
      </div>
    );
  }
  if (isError || !data) return null;
  const without = data.servicesWithoutAssignee;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/60 px-4 py-2 text-sm text-muted-foreground tabular-nums lg:px-6"
    >
      {data.overdue > 0 ? (
        <span className="flex items-center gap-1 font-medium text-destructive">
          <HugeiconsIcon
            icon={Alert02Icon}
            strokeWidth={2}
            aria-hidden
            className="size-4"
          />
          {data.overdue} overdue
        </span>
      ) : (
        <span>0 overdue</span>
      )}
      <span aria-hidden="true">·</span>
      <span>{data.dueNext7Days} due in the next 7 days</span>
      <span aria-hidden="true">·</span>
      <span>{data.open} open</span>
      {without !== null && without > 0 ? (
        <>
          <span aria-hidden="true">·</span>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 max-md:min-h-11"
            onClick={() => setListOpen(true)}
          >
            {without === 1
              ? "1 service has no one assigned"
              : `${without} services have no one assigned`}
          </Button>
          <Unassigned open={listOpen} onOpenChange={setListOpen} />
        </>
      ) : null}
    </div>
  );
}
