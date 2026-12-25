"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { LIVE_REAUTH_MIN_GAP_MS } from "@/lib/constants";
import { createLiveSocket, type LiveSocket } from "@/lib/live";
import { isSafeAppPath } from "@/lib/notifications";
import { usePushDevice } from "@/hooks/usePushDevice";
import { useAppDispatch, useAppSelector, useAppStore } from "@/store";
import {
  notificationsApi,
  useGetPushConfigQuery,
} from "@/store/api/notificationsApi";
import { baseApi } from "@/store/api/baseApi";
import type {
  ListNotificationsParams,
  LiveNotificationNew,
  LiveNotificationRead,
} from "@/types";

export type LiveStatus = "connecting" | "connected" | "offline";

type LiveContextValue = {
  status: LiveStatus;
  /** Closes the connection now (sign-out does this before it calls the API). */
  close: () => void;
};

const LiveContext = createContext<LiveContextValue>({
  status: "offline",
  close: () => undefined,
});

/** The state of the live connection, for the bell's fallback poll. */
export function useLiveStatus(): LiveStatus {
  return useContext(LiveContext).status;
}

export function useCloseLive(): () => void {
  return useContext(LiveContext).close;
}

const LIST_TAG = { type: "Notification", id: "LIST" } as const;

/**
 * Keeps one Socket.IO connection to the API while someone is signed in and writes what arrives into
 * the RTK Query cache (no slice holds server data). New and read notices update the bell at once;
 * the bell's own poll is only the fallback. Also syncs this browser's push registration once per
 * load, and opens a page when a system notification asks an open tab to.
 */
export function LiveNotifications({ children }: { children: React.ReactNode }) {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const router = useRouter();
  const hasToken = useAppSelector((state) => state.auth.accessToken !== null);
  const expiresAt = useAppSelector((state) => state.auth.accessTokenExpiresAt);
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const socketRef = useRef<LiveSocket | null>(null);
  const lastReauth = useRef(0);
  const { sync } = usePushDevice();
  const { data: pushConfig } = useGetPushConfigQuery(undefined, {
    skip: !hasToken,
  });

  useEffect(() => {
    if (!hasToken) return;
    let cancelled = false;
    let socket: LiveSocket | null = null;
    let hasConnected = false;

    function refetchUnread() {
      return dispatch(
        notificationsApi.endpoints.getUnreadNotifications.initiate(undefined, {
          forceRefetch: true,
          subscribe: false,
        }),
      );
    }

    async function reauth() {
      const now = Date.now();
      if (now - lastReauth.current < LIVE_REAUTH_MIN_GAP_MS) return;
      lastReauth.current = now;
      // A 401 here refreshes the cookie through the base query, or signs the person out.
      await refetchUnread();
      if (
        !cancelled &&
        store.getState().auth.accessToken &&
        socket &&
        !socket.active
      ) {
        socket.connect();
      }
    }

    function onNew({ item, unreadCount }: LiveNotificationNew) {
      dispatch(
        notificationsApi.util.updateQueryData(
          "getUnreadNotifications",
          undefined,
          (draft) => {
            draft.count = unreadCount;
            draft.latest = {
              id: item.id,
              title: item.title,
              link: item.link,
              createdAt: item.createdAt,
            };
          },
        ),
      );
      const tags: Parameters<typeof baseApi.util.invalidateTags>[0] = [LIST_TAG];
      if (item.kind === "NEW_LEAD" || item.kind === "LEAD_ASSIGNED") {
        tags.push({ type: "Lead", id: "LIST" }, "Dashboard");
      }
      dispatch(baseApi.util.invalidateTags(tags));
    }

    function onRead({ ids, unreadCount }: LiveNotificationRead) {
      let latestWasRead = ids === null;
      dispatch(
        notificationsApi.util.updateQueryData(
          "getUnreadNotifications",
          undefined,
          (draft) => {
            draft.count = unreadCount;
            if (ids === null || draft.latest === null) {
              if (unreadCount === 0) draft.latest = null;
            } else if (ids.includes(draft.latest.id)) {
              latestWasRead = true;
              if (unreadCount === 0) draft.latest = null;
            }
          },
        ),
      );
      if (ids === null) {
        dispatch(baseApi.util.invalidateTags([LIST_TAG]));
      } else {
        const readAt = new Date().toISOString();
        const entries = notificationsApi.util
          .selectInvalidatedBy(store.getState(), [LIST_TAG])
          .filter((entry) => entry.endpointName === "listNotifications");
        for (const entry of entries) {
          dispatch(
            notificationsApi.util.updateQueryData(
              "listNotifications",
              entry.originalArgs as ListNotificationsParams | void,
              (draft) => {
                for (const item of draft.items) {
                  if (ids.includes(item.id) && !item.readAt) item.readAt = readAt;
                }
              },
            ),
          );
        }
      }
      // The next unread one is not in the event: ask for it.
      if (latestWasRead && unreadCount > 0) void refetchUnread();
    }

    void createLiveSocket(() => store.getState().auth.accessToken).then(
      (created) => {
        if (cancelled) {
          created.disconnect();
          return;
        }
        socket = created;
        socketRef.current = created;
        created.on("connect", () => {
          setStatus("connected");
          if (hasConnected) {
            // Anything written while offline: refetch the number and the list.
            void refetchUnread();
            dispatch(baseApi.util.invalidateTags([LIST_TAG]));
          }
          hasConnected = true;
        });
        created.on("disconnect", () => setStatus("offline"));
        created.on("connect_error", (error) => {
          setStatus("offline");
          // Socket.IO does not retry after a refusal by the server's middleware.
          if (error.message === "UNAUTHORIZED") void reauth();
        });
        created.on("notification:new", onNew);
        created.on("notification:read", onRead);
        created.on("session:ended", () => {
          setStatus("offline");
          void reauth();
        });
      },
    );

    return () => {
      cancelled = true;
      socketRef.current = null;
      socket?.removeAllListeners();
      socket?.disconnect();
    };
  }, [hasToken, dispatch, store]);

  // A refreshed token means a new session: reconnect so the socket belongs to it.
  const firstExpiry = useRef(true);
  useEffect(() => {
    if (firstExpiry.current) {
      firstExpiry.current = false;
      return;
    }
    const socket = socketRef.current;
    if (!socket || !expiresAt) return;
    socket.disconnect();
    socket.connect();
  }, [expiresAt]);

  // A system notification clicked while a tab is open but not controlled by the worker.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    function onMessage(event: MessageEvent) {
      const data: unknown = event.data;
      if (
        typeof data === "object" &&
        data !== null &&
        (data as { type?: unknown }).type === "open"
      ) {
        const link = (data as { link?: unknown }).link;
        if (isSafeAppPath(link)) router.push(link);
      }
    }
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () =>
      navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  // This browser's push registration, once per page load.
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current || !pushConfig) return;
    synced.current = true;
    void sync(pushConfig).catch(() => {
      console.warn("[LiveNotifications] push sync failed");
    });
  }, [pushConfig, sync]);

  const close = useCallback(() => {
    socketRef.current?.disconnect();
  }, []);
  const value = useMemo<LiveContextValue>(
    () => ({ status: hasToken ? status : "offline", close }),
    [hasToken, status, close],
  );

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
