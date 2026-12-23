/**
 * Document requests to the shapes the work sheet reads (plan 25, 4.3). Pure:
 * no database, no clock; the caller passes today and the company time zone.
 */
import { companyDay, addLocalDays } from '../common/company-time';
import type { Prisma } from '../generated/prisma/client';
import { dateOnly } from '../sales-documents/dates';
import type {
  DocumentEmailState,
  DocumentRequestView,
} from './client-services.types';

export const DOCUMENT_REQUEST_SELECT = {
  id: true,
  message: true,
  sendBy: true,
  requestedAt: true,
  requestedBy: { select: { id: true, name: true, isActive: true } },
  contactCount: true,
  emailStartedAt: true,
  emailedAt: true,
  emailError: true,
  closedAt: true,
  closeReason: true,
} satisfies Prisma.DocumentRequestSelect;

export type DocumentRequestRow = Prisma.DocumentRequestGetPayload<{
  select: typeof DOCUMENT_REQUEST_SELECT;
}>;

/** A closed request is still shown for this many days after it closed. */
export const CLOSED_REQUEST_SHOWN_DAYS = 30;

export function isOpenRequest(
  row: Pick<DocumentRequestRow, 'closedAt'>,
): boolean {
  return row.closedAt === null;
}

/** The first email's state, from what the action recorded. */
export function emailStateOf(
  row: Pick<DocumentRequestRow, 'emailStartedAt' | 'emailedAt' | 'emailError'>,
): DocumentEmailState {
  if (row.emailedAt !== null) return 'SENT';
  if (row.emailStartedAt !== null) {
    // Started and not recorded: it may or may not have arrived. A refusal is known.
    return row.emailError === 'REFUSED'
      ? 'NOT_DELIVERED'
      : 'MAY_NOT_HAVE_ARRIVED';
  }
  return row.emailError === 'MAIL_OFF' ? 'MAIL_OFF' : 'NOT_SENT';
}

/** Company date a request was made on. */
export function askedOn(requestedAt: Date, timeZone: string): string {
  return companyDay(requestedAt, timeZone);
}

export type RequestViewContext = {
  today: string;
  timeZone: string;
  /** `CLIENT_SERVICES.send` and `edit`, work open, service and client active. */
  canAsk: boolean;
  /** `send`, work still Waiting for documents, service and client active. */
  canSendAgain: boolean;
  canEdit: boolean;
};

/** The request to show: the open one, else a closed one from the last 30 days. */
export function shownRequest(
  latest: DocumentRequestRow | undefined,
  ctx: Pick<RequestViewContext, 'today' | 'timeZone'>,
): DocumentRequestRow | null {
  if (latest === undefined) return null;
  if (isOpenRequest(latest)) return latest;
  const closed = latest.closedAt;
  if (closed === null) return null;
  const limit = addLocalDays(ctx.today, -CLOSED_REQUEST_SHOWN_DAYS);
  return companyDay(closed, ctx.timeZone) >= limit ? latest : null;
}

export function documentRequestView(
  row: DocumentRequestRow,
  ctx: RequestViewContext,
  nextReminderAt: Date | null,
): DocumentRequestView {
  const open = isOpenRequest(row);
  const state = emailStateOf(row);
  const unsent = row.emailStartedAt === null && row.emailedAt === null;
  return {
    id: row.id,
    message: row.message,
    sendBy: row.sendBy === null ? null : dateOnly(row.sendBy),
    requestedAt: row.requestedAt.toISOString(),
    requestedBy: {
      id: row.requestedBy.id,
      name: row.requestedBy.name,
      isActive: row.requestedBy.isActive,
    },
    email: {
      state,
      at: row.emailedAt === null ? null : row.emailedAt.toISOString(),
      contacts: row.contactCount,
    },
    nextReminderAt:
      open && nextReminderAt !== null ? nextReminderAt.toISOString() : null,
    closedAt: row.closedAt === null ? null : row.closedAt.toISOString(),
    closeReason: row.closeReason,
    actions: {
      askAgain: open && ctx.canAsk,
      sendAgain: open && unsent && ctx.canSendAgain,
      stop: open && ctx.canEdit,
    },
  };
}
