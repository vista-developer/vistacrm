"use client";

import { useState } from "react";
import { NotificationRow } from "@/components/notifications/NotificationRow";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useListNotificationsQuery } from "@/store/api/notificationsApi";
import type { NotificationItem } from "@/types";

const PAGE_SIZE = 20;

function NotificationPage({
  page,
  timeZone,
  onOpen,
  onMore,
}: {
  page: number;
  timeZone: string;
  onOpen: (notification: NotificationItem) => void;
  onMore: () => void;
}) {
  const { currentData, isError, isFetching, refetch } =
    useListNotificationsQuery(
      { page, limit: PAGE_SIZE },
      { refetchOnMountOrArgChange: true },
    );

  if (isError && !currentData) {
    return (
      <li className="flex flex-col items-start gap-2 px-4 py-4">
        <p className="text-sm text-muted-foreground" role="alert">
          Notifications could not be loaded
        </p>
        <Button size="sm" variant="secondary" onClick={() => void refetch()}>
          Retry
        </Button>
      </li>
    );
  }
  if (!currentData) {
    return (
      <li aria-busy="true" aria-label="Loading notifications" className="grid gap-2 p-4">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </li>
    );
  }
  if (page === 1 && currentData.items.length === 0) {
    return (
      <li className="px-4 py-6 text-sm text-muted-foreground">
        No notifications yet.
      </li>
    );
  }
  const hasMore = currentData.page * currentData.limit < currentData.total;
  return (
    <>
      {currentData.items.map((notification) => (
        <NotificationRow
          key={notification.id}
          notification={notification}
          timeZone={timeZone}
          onOpen={onOpen}
        />
      ))}
      {hasMore ? (
        <li className="flex justify-center p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isFetching}
            onClick={onMore}
          >
            Show more
          </Button>
        </li>
      ) : null}
    </>
  );
}

/** The notifications, newest first, 20 a page. Each page is its own query; Show more adds one. */
export function NotificationList({
  timeZone,
  onOpen,
}: {
  timeZone: string;
  onOpen: (notification: NotificationItem) => void;
}) {
  const [pages, setPages] = useState(1);
  return (
    <ul className="max-h-[70svh] divide-y divide-border/60 overflow-y-auto">
      {Array.from({ length: pages }, (_, index) => (
        <NotificationPage
          key={index + 1}
          page={index + 1}
          timeZone={timeZone}
          onOpen={onOpen}
          onMore={() => setPages((count) => Math.max(count, index + 2))}
        />
      ))}
    </ul>
  );
}
