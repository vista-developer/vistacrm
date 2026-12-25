"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Notification01Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { useLiveStatus } from "@/components/notifications/LiveNotifications";
import { NotificationList } from "@/components/notifications/NotificationList";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { BELL_POLL_CONNECTED_MS, BELL_POLL_OFFLINE_MS } from "@/lib/constants";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { usePushStatus } from "@/hooks/usePushDevice";
import { useStoredChoice } from "@/hooks/useStoredChoice";
import {
  useGetPushConfigQuery,
  useGetUnreadNotificationsQuery,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
} from "@/store/api/notificationsApi";
import type { NotificationItem } from "@/types";

const POPUP_CHOICES = ["on", "off"] as const;
const PUSH_HINT_CHOICES = ["dismissed"] as const;

/**
 * The header bell: the unread number, the list in a popover, and a small pop-up message when a new
 * one arrives while the app is open (it can be turned off on this device). New notices arrive live;
 * the number is also checked every 5 minutes while the live connection is up and every minute while
 * it is not, and on focus. The first answer after the page opens only sets the starting point, so a
 * reload never replays old ones.
 */
export function NotificationBell() {
  const router = useRouter();
  const timeZone = useCompanyTimeZone();
  const [open, setOpen] = useState(false);
  const live = useLiveStatus();
  const { stored: popupChoice } = useStoredChoice("notifications.popups", POPUP_CHOICES);
  const { stored: hintChoice, choose: chooseHint } = useStoredChoice(
    "notifications.pushHint",
    PUSH_HINT_CHOICES,
  );
  const { support, permission } = usePushStatus();
  const { data: pushConfig } = useGetPushConfigQuery();
  const popupsOn = popupChoice !== "off";
  const showPushHint =
    support === "supported" &&
    permission === "default" &&
    pushConfig?.enabled === true &&
    hintChoice !== "dismissed";
  const { data } = useGetUnreadNotificationsQuery(undefined, {
    pollingInterval:
      live === "connected" ? BELL_POLL_CONNECTED_MS : BELL_POLL_OFFLINE_MS,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
  });
  const [markRead] = useMarkNotificationReadMutation();
  const [markAll, { isLoading: markingAll }] =
    useMarkAllNotificationsReadMutation();
  // The newest message already seen (null: none), and whether the first answer has arrived.
  const baseline = useRef<{ ready: boolean; id: string | null; at: string | null }>({
    ready: false,
    id: null,
    at: null,
  });
  const openRef = useRef(open);
  const popupsRef = useRef(popupsOn);
  useEffect(() => {
    openRef.current = open;
    popupsRef.current = popupsOn;
  }, [open, popupsOn]);

  const count = data?.count ?? 0;

  useEffect(() => {
    if (!data) return;
    const seen = baseline.current;
    const next = data.latest;
    if (!seen.ready) {
      baseline.current = { ready: true, id: next?.id ?? null, at: next?.createdAt ?? null };
      return;
    }
    if (!next || next.id === seen.id) return;
    const isNew =
      seen.at === null || new Date(next.createdAt).getTime() > new Date(seen.at).getTime();
    if (!isNew) {
      // An older one became the newest unread because a newer one was read.
      baseline.current = { ...seen, id: next.id };
      return;
    }
    baseline.current = { ready: true, id: next.id, at: next.createdAt };
    if (openRef.current || !popupsRef.current) return;
    toast(next.title, {
      action: {
        label: "Open",
        onClick: () => {
          void markRead(next.id);
          if (next.link) router.push(next.link);
        },
      },
    });
  }, [data, markRead, router]);

  function openNotification(notification: NotificationItem) {
    if (!notification.readAt) void markRead(notification.id);
    setOpen(false);
    if (notification.link) router.push(notification.link);
  }

  const label =
    count > 0 ? `Notifications, ${count} unread` : "Notifications";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="relative"
            aria-label={label}
          />
        }
      >
        <HugeiconsIcon
          icon={Notification01Icon}
          strokeWidth={2}
          className="size-5"
        />
        {count > 0 ? (
          <Badge
            aria-hidden="true"
            className="absolute -end-0.5 -top-0.5 h-4 min-w-4 px-1 text-[0.625rem] tabular-nums"
          >
            {count > 9 ? "9+" : count}
          </Badge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[calc(100vw-2rem)] gap-0 p-0 sm:w-96"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-2">
          <h2 className="text-sm font-semibold">Notifications</h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={count === 0 || markingAll}
            onClick={() => void markAll()}
          >
            Mark all as read
          </Button>
        </div>
        <div className="border-t border-border/60">
          <NotificationList timeZone={timeZone} onOpen={openNotification} />
        </div>
        {showPushHint ? (
          <div className="flex items-center justify-between gap-2 border-t border-border/60 px-4 py-2">
            <Link
              href="/profile#notifications"
              onClick={() => setOpen(false)}
              className="text-sm text-primary underline-offset-4 hover:underline"
            >
              Get notices with the app closed
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Dismiss this suggestion"
              onClick={() => chooseHint("dismissed")}
            >
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden />
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
