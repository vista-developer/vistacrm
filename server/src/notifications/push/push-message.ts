import type { NotificationKind, PushMessage } from '../notifications.types';
import { safeAppLink } from '../notification-link';

export const PUSH_BODY = 'Open Vista to see it.';

/** Fixed wording per kind (plan 28c, 5.7); null for a kind that is never pushed. */
export function pushTitle(kind: NotificationKind): string | null {
  switch (kind) {
    case 'FOLLOW_UP_DUE':
      return 'A follow-up is due';
    case 'QUOTATION_EXPIRY':
      return 'A quotation is about to expire';
    case 'QUOTATION_NO_RESPONSE':
      return 'A quotation has had no reply';
    case 'QUOTATION_ACCEPTED':
      return 'A quotation was accepted';
    case 'PAYMENT_RECEIVED':
      return 'A payment came in';
    case 'PROFORMA_ATTENTION':
      return 'A proforma needs you';
    case 'PAYMENT_DUE':
      return 'A payment is due';
    case 'PAYMENT_OVERDUE':
      return 'A payment is late';
    case 'SERVICE_DUE':
      return 'Service work is due';
    case 'SERVICE_OVERDUE':
      return 'Service work is late';
    case 'DOCUMENT_REQUEST':
      return null;
    case 'NEW_LEAD':
      return 'A new lead to assign';
    case 'INTEGRATION_ATTENTION':
      return 'An integration needs attention';
    case 'LEAD_ASSIGNED':
      return 'You were given a lead';
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

/**
 * What the device is told. Never the stored title or body (they can name
 * clients and amounts, and system notifications show on lock screens).
 */
export function buildPushMessage(row: {
  id: string;
  kind: NotificationKind;
  link: string | null;
}): PushMessage | null {
  const title = pushTitle(row.kind);
  if (title === null) return null;
  return {
    v: 1,
    id: row.id,
    kind: row.kind,
    title,
    body: PUSH_BODY,
    link: safeAppLink(row.link),
  };
}
