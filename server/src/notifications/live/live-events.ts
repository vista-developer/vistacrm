import type {
  LiveNotificationNew,
  LiveNotificationRead,
  LiveSessionEnded,
} from '../notifications.types';

/** Server to client events of the `/notifications` namespace. */
export type LiveEvent =
  | { event: 'notification:new'; payload: LiveNotificationNew }
  | { event: 'notification:read'; payload: LiveNotificationRead }
  | { event: 'session:ended'; payload: LiveSessionEnded };

/** What the server sets on each socket after the handshake; nothing comes from the client. */
export type LiveSocketData = {
  userId: string;
  companyId: string;
  sessionId: string;
  /** Epoch milliseconds of the access token's `exp`. */
  expiresAt: number;
};
