"use client";

import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { shortDay } from "@/lib/engagements";
import { fullDateTime } from "@/lib/relative-time";
import { SERVICE_CYCLE_STATUS_LABEL } from "@/lib/service-work";
import { useGetServiceCycleHistoryQuery } from "@/store/api/clientServicesApi";
import type {
  ServiceCycleStatus,
  ServiceWorkHistoryItem,
} from "@/types";

const PAGE = 10;

function Row({ item }: { item: ServiceWorkHistoryItem }) {
  const timeZone = useCompanyTimeZone();
  const actor = item.actor?.name ?? "The system";
  const status = (s: ServiceCycleStatus | null) =>
    s ? SERVICE_CYCLE_STATUS_LABEL[s] : "";
  const lines: string[] = [];
  let headline = "changed this work";

  if (item.action === "STATUS_CHANGED") {
    headline =
      item.fromStatus && item.toStatus
        ? `moved this from ${status(item.fromStatus)} to ${status(item.toStatus)}`
        : `moved this to ${status(item.toStatus)}`;
    if (item.toStatus === "DONE") {
      if (item.completedOn)
        lines.push(`Finished on ${shortDay(item.completedOn)}`);
      if (item.referenceNumber) lines.push(`Reference ${item.referenceNumber}`);
    }
    if (item.toStatus === "SKIPPED" && item.skipReason)
      lines.push(`Not needed: ${item.skipReason}`);
  } else if (item.action === "UPDATED") {
    const parts: string[] = [];
    if (item.noteChanged) parts.push("changed the note");
    if (item.referenceNumber !== null)
      parts.push(`changed the reference to ${item.referenceNumber}`);
    else if (!item.noteChanged) parts.push("cleared the reference");
    headline = parts.join(" and ");
  } else if (item.action === "ASSIGNED") {
    const to = item.toAssignee?.name ?? "someone else";
    headline = item.fromAssignee
      ? `gave this work to ${to} (from ${item.fromAssignee.name})`
      : `gave this work to ${to}`;
  } else if (item.action === "DOCUMENTS_REQUESTED") {
    headline = "asked the client for documents";
  } else if (item.action === "DOCUMENTS_STOPPED") {
    headline = "stopped document reminders";
  } else if (item.action === "DUE_CHANGED") {
    const from = item.fromDue ? shortDay(item.fromDue) : "none";
    const to = item.toDue ? shortDay(item.toDue) : "none";
    headline = `moved the due date from ${from} to ${to}`;
    if (item.reason) lines.push(`Reason: ${item.reason}`);
  }
  // Any other (future) action keeps the neutral "changed this work".

  return (
    <li className="grid gap-1 py-2.5 text-sm">
      <p className="wrap-anywhere">
        <span className="font-medium">{actor}</span> {headline}
      </p>
      {lines.map((line) => (
        <p key={line} className="text-muted-foreground wrap-anywhere">
          {line}
        </p>
      ))}
      <time
        dateTime={item.at}
        className="text-xs text-muted-foreground tabular-nums"
      >
        {fullDateTime(item.at, timeZone)}
      </time>
    </li>
  );
}

function Page({
  id,
  cursor,
  isFirst,
}: {
  id: string;
  cursor?: string;
  isFirst: boolean;
}) {
  const [older, setOlder] = useState(false);
  const { data, isLoading, isError, isFetching, refetch } =
    useGetServiceCycleHistoryQuery({ id, cursor, limit: PAGE });

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label="Loading history" className="grid gap-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center gap-3">
          History could not be loaded.
          <Button
            type="button"
            size="sm"
            className="max-md:h-11"
            variant="secondary"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <>
      {data.items.length === 0 && isFirst ? (
        <p className="text-sm text-muted-foreground">No changes yet.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {data.items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </ul>
      )}
      {data.nextCursor ? (
        older ? (
          <Page id={id} cursor={data.nextCursor} isFirst={false} />
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-start max-md:h-11"
            onClick={() => setOlder(true)}
          >
            Show older
          </Button>
        )
      ) : null}
    </>
  );
}

/** Who changed what and when, newest first, loaded ten at a time. */
export function ServiceWorkHistory({ id }: { id: string }) {
  return (
    <div className="grid gap-1">
      <Page id={id} isFirst />
    </div>
  );
}
