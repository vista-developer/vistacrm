/**
 * The "Emails to the client" list of a piece of work (plan 25, 4.3). Pure: it
 * turns the work's document requests and their client reminder events into
 * rows. Names and addresses never appear: a row only counts contacts.
 */
import { CLIENT_EMAIL_HISTORY_MAX } from '../common/constants';
import { companyDay } from '../common/company-time';
import type { ReminderSkipReason } from '../generated/prisma/client';
import type { DocumentEventHistory } from '../reminders/reminder-history.service';
import type { WorkClientEmailRow } from './client-services.types';
import {
  emailStateOf,
  type DocumentRequestRow,
} from './document-request-views';

export const NOTE_MAY_NOT_HAVE_ARRIVED = 'May not have arrived';
export const NOTE_NOT_DELIVERED = 'Could not be delivered';
export const NOTE_MAIL_OFF = 'Email is not set up';
export const NOTE_NOT_SENT = 'Not sent. It can be sent again';
export const NOTE_NOBODY =
  'Nobody at this client can be asked. Add a contact, then send it again';

/** The words for a skipped email, for the staff who read the sheet. */
export function skipNote(reason: ReminderSkipReason | null): string | null {
  switch (reason) {
    case null:
      return null;
    case 'SUBJECT_CLOSED':
      return 'Work moved on before the reminder';
    case 'NO_DOCUMENT':
      return 'The first request did not go out';
    case 'MAIL_OFF':
      return NOTE_MAIL_OFF;
    case 'ALREADY_TODAY':
      return 'Already emailed today';
    case 'RECORD_ARCHIVED':
      return 'The client was archived';
    case 'LATE':
      return 'Not sent in time';
    case 'STALE':
    case 'RULE_CHANGED':
      return 'No longer planned';
    case 'NO_ACCESS':
    case 'RECIPIENT_INACTIVE':
    case 'PAYMENT_PROCESSING':
      return 'Not sent';
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

type Cell = {
  at: Date;
  state: WorkClientEmailRow['state'];
  note: string | null;
};

type Event = DocumentEventHistory['events'][number];

function cellOf(event: Event): Cell {
  switch (event.status) {
    case 'SENT':
      return { at: event.sentAt ?? event.fireAt, state: 'SENT', note: null };
    case 'FAILED':
      return {
        at: event.fireAt,
        state: 'NOT_DELIVERED',
        note:
          event.lastError === 'MAIL_UNKNOWN'
            ? NOTE_MAY_NOT_HAVE_ARRIVED
            : NOTE_NOT_DELIVERED,
      };
    case 'SKIPPED':
      return {
        at: event.fireAt,
        state: 'SKIPPED',
        note: skipNote(event.skipReason),
      };
    case 'PENDING':
      // The mail server may have been spoken to: it is never sent again.
      return event.started
        ? {
            at: event.fireAt,
            state: 'NOT_DELIVERED',
            note: NOTE_MAY_NOT_HAVE_ARRIVED,
          }
        : { at: event.fireAt, state: 'PLANNED', note: null };
    default: {
      const unreachable: never = event.status;
      return unreachable;
    }
  }
}

const STATE_RANK: Record<WorkClientEmailRow['state'], number> = {
  SENT: 0,
  NOT_DELIVERED: 1,
  PLANNED: 2,
  SKIPPED: 3,
};

/** The row of a request's first email. */
export function firstEmailRow(
  request: Pick<
    DocumentRequestRow,
    | 'requestedAt'
    | 'emailStartedAt'
    | 'emailedAt'
    | 'emailError'
    | 'contactCount'
  >,
): WorkClientEmailRow {
  const state = emailStateOf(request);
  const base = {
    kind: 'DOCUMENT_REQUEST' as const,
    contacts: request.contactCount,
  };
  switch (state) {
    case 'SENT':
      return {
        ...base,
        state: 'SENT',
        at: (request.emailedAt ?? request.requestedAt).toISOString(),
        note: null,
      };
    case 'MAIL_OFF':
      return {
        ...base,
        state: 'SKIPPED',
        at: request.requestedAt.toISOString(),
        note: NOTE_MAIL_OFF,
      };
    case 'NOT_SENT':
      return {
        ...base,
        state: 'NOT_DELIVERED',
        at: request.requestedAt.toISOString(),
        note:
          request.emailError === 'NO_CONTACTS' ? NOTE_NOBODY : NOTE_NOT_SENT,
      };
    case 'NOT_DELIVERED':
      return {
        ...base,
        state: 'NOT_DELIVERED',
        at: request.requestedAt.toISOString(),
        note: NOTE_NOT_DELIVERED,
      };
    case 'MAY_NOT_HAVE_ARRIVED':
      return {
        ...base,
        state: 'NOT_DELIVERED',
        at: request.requestedAt.toISOString(),
        note: NOTE_MAY_NOT_HAVE_ARRIVED,
      };
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

export function documentEmailRows(input: {
  requests: readonly Pick<
    DocumentRequestRow,
    | 'id'
    | 'requestedAt'
    | 'emailStartedAt'
    | 'emailedAt'
    | 'emailError'
    | 'contactCount'
  >[];
  history: DocumentEventHistory;
  timeZone: string;
}): WorkClientEmailRow[] {
  const groups = new Map<string, Cell[]>();
  for (const event of input.history.events) {
    const key = `${event.documentRequestId}:${companyDay(event.fireAt, input.timeZone)}`;
    const cells = groups.get(key);
    const cell = cellOf(event);
    if (cells === undefined) groups.set(key, [cell]);
    else cells.push(cell);
  }
  const rows: WorkClientEmailRow[] = [];
  for (const cells of groups.values()) {
    const best = Math.min(...cells.map((cell) => STATE_RANK[cell.state]));
    const same = cells.filter((cell) => STATE_RANK[cell.state] === best);
    const first = same.reduce((a, b) => (a.at <= b.at ? a : b));
    rows.push({
      kind: 'DOCUMENT_REMINDER',
      state: first.state,
      at: first.at.toISOString(),
      contacts: same.length,
      note: first.note,
    });
  }
  // Every day: only the next planned email is listed, plus everything sent.
  let kept = rows;
  if (input.history.daily) {
    const planned = rows
      .filter((row) => row.state === 'PLANNED')
      .sort((a, b) => (a.at < b.at ? -1 : 1));
    const next = planned[0];
    kept = rows.filter((row) => row.state !== 'PLANNED' || row === next);
  }
  for (const request of input.requests) kept.push(firstEmailRow(request));
  return kept
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, CLIENT_EMAIL_HISTORY_MAX);
}

/** The earliest planned email of a request that nobody has started, after `now`. */
export function nextPlannedAt(
  history: DocumentEventHistory,
  requestId: string,
  now: Date,
): Date | null {
  let next: Date | null = null;
  for (const event of history.events) {
    if (
      event.documentRequestId !== requestId ||
      event.status !== 'PENDING' ||
      event.started ||
      event.fireAt.getTime() <= now.getTime()
    ) {
      continue;
    }
    if (next === null || event.fireAt.getTime() < next.getTime()) {
      next = event.fireAt;
    }
  }
  return next;
}
