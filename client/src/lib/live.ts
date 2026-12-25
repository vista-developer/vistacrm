import type { Socket } from "socket.io-client";
import {
  getApiBaseUrl,
  LIVE_NAMESPACE,
  LIVE_RECONNECT_DELAY_MAX_MS,
  LIVE_RECONNECT_DELAY_MS,
} from "@/lib/constants";
import type {
  LiveNotificationNew,
  LiveNotificationRead,
  LiveSessionEnded,
} from "@/types";

/** Server to client events only (plan 28c 4.4). The client sends nothing. */
export type LiveEvents = {
  "notification:new": (payload: LiveNotificationNew) => void;
  "notification:read": (payload: LiveNotificationRead) => void;
  "session:ended": (payload: LiveSessionEnded) => void;
};

export type LiveSocket = Socket<LiveEvents, Record<string, never>>;

/**
 * The live connection to the API. The browser sends the access cookie; `auth.token` is the second
 * choice and is read again on every reconnect so it is always the latest token. Loaded on demand so
 * the socket library stays out of pages that never open one.
 */
export async function createLiveSocket(
  getToken: () => string | null,
): Promise<LiveSocket> {
  const { io } = await import("socket.io-client");
  return io(`${getApiBaseUrl()}${LIVE_NAMESPACE}`, {
    withCredentials: true,
    transports: ["websocket", "polling"],
    auth: (callback) => callback({ token: getToken() ?? undefined }),
    reconnectionDelay: LIVE_RECONNECT_DELAY_MS,
    reconnectionDelayMax: LIVE_RECONNECT_DELAY_MAX_MS,
    randomizationFactor: 0.5,
  });
}
