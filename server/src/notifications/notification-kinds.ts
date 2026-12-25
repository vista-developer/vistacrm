import type { NotificationKind } from './notifications.types';

/**
 * Every kind a person can set, in the fixed order of the settings screen
 * (follow-ups, leads, quotations, proformas, payments, service work,
 * integrations). `DOCUMENT_REQUEST` is a client-only subject, never in the app.
 */
export const PREFERENCE_KINDS = [
  'FOLLOW_UP_DUE',
  'NEW_LEAD',
  'LEAD_ASSIGNED',
  'QUOTATION_EXPIRY',
  'QUOTATION_NO_RESPONSE',
  'QUOTATION_ACCEPTED',
  'PROFORMA_ATTENTION',
  'PAYMENT_RECEIVED',
  'PAYMENT_DUE',
  'PAYMENT_OVERDUE',
  'SERVICE_DUE',
  'SERVICE_OVERDUE',
  'INTEGRATION_ATTENTION',
] as const satisfies readonly NotificationKind[];

/** Only a lead notice can leave the bell. */
export function isInAppLocked(kind: NotificationKind): boolean {
  return kind !== 'LEAD_ASSIGNED';
}
