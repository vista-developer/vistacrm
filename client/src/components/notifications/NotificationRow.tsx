"use client";

import { formatNotificationTime } from "@/lib/notifications";
import { fullDateTime } from "@/lib/relative-time";
import { cn } from "@/lib/utils";
import type { NotificationItem } from "@/types";

/** One notification as a button over the whole row. Unread ones have a dot and a heavier title. */
export function NotificationRow({
  notification,
  timeZone,
  onOpen,
}: {
  notification: NotificationItem;
  timeZone: string;
  onOpen: (notification: NotificationItem) => void;
}) {
  const unread = notification.readAt === null;
  return (
    <li>
      <button
        type="button"
        className="flex w-full items-start gap-3 px-4 py-3 text-start outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
        onClick={() => onOpen(notification)}
      >
        <span className="mt-1.5 flex size-2 shrink-0" aria-hidden={!unread}>
          {unread ? (
            <>
              <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
              <span className="sr-only">Unread</span>
            </>
          ) : null}
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className={cn("text-sm", unread && "font-medium")}>
            {notification.title}
          </span>
          <span className="line-clamp-2 text-sm text-muted-foreground">
            {notification.body}
          </span>
          <time
            dateTime={notification.createdAt}
            title={fullDateTime(notification.createdAt, timeZone)}
            className="text-xs text-muted-foreground"
          >
            {formatNotificationTime(notification.createdAt, timeZone)}
          </time>
        </span>
      </button>
    </li>
  );
}
