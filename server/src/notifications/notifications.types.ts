import type { NotificationKind } from '../generated/prisma/client';

export type { NotificationKind };

/** Wire types, mirrored in client/src/types/index.ts (plan 17, section 4). */
export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

export type UnreadNotifications = {
  count: number;
  /** The newest unread one, for the pop-up message. */
  latest: Pick<NotificationItem, 'id' | 'title' | 'link' | 'createdAt'> | null;
};

/** What the reminder engine writes. `dedupeKey` is unique per person. */
export type NewNotification = {
  companyId: string;
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  dedupeKey: string;
};

/** Plan 28c, 4.1: wire types, mirrored in client/src/types/index.ts. */
export type PushConfig = {
  /** False when the VAPID variables are not set: push is off on this server. */
  enabled: boolean;
  /** Base64url VAPID public key (applicationServerKey); null when off. */
  publicKey: string | null;
};

export type PushDevice = {
  id: string;
  label: string | null;
  /** sha256 hex of the endpoint; the client hashes its own endpoint to find "this device". */
  endpointHash: string;
  createdAt: string;
  lastSuccessAt: string | null;
  /** failureCount > 0. */
  failing: boolean;
};

export type PushTestResult = { sent: number; removed: number; failed: number };

export type NotificationPreferenceItem = {
  kind: NotificationKind;
  inApp: boolean;
  push: boolean;
  /** True for every kind except LEAD_ASSIGNED: the bell cannot be turned off. */
  inAppLocked: boolean;
};

export type NotificationPreferences = { items: NotificationPreferenceItem[] };

// Socket events (server to client only), namespace /notifications.
export type LiveNotificationNew = {
  item: NotificationItem;
  unreadCount: number;
};
export type LiveNotificationRead = {
  /** Null: all of them. */
  ids: string[] | null;
  unreadCount: number;
};
export type LiveSessionEnded = { reason: 'RENEW' | 'ENDED' };

/** Push message (server to service worker), JSON, encrypted by web-push. */
export type PushMessage = {
  v: 1;
  /** The notification id, also the system notification's tag. */
  id: string;
  kind: NotificationKind;
  /** Fixed wording per kind, never record names or amounts. */
  title: string;
  /** Fixed: "Open Vista to see it." */
  body: string;
  /** The notification's app path (ids only). */
  link: string | null;
};

/** What the feed reads from a new row: no title or body. */
export type FeedRow = {
  id: string;
  companyId: string;
  userId: string;
  kind: NotificationKind;
  link: string | null;
  createdAt: Date;
};
