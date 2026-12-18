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
