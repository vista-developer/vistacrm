/**
 * The "Emails to the client" list of a billing period (plan 23, 4.3). Pure:
 * it turns the period's client reminder events and its proforma into rows.
 * Names and addresses never appear: a row only counts contacts.
 */
import { CLIENT_EMAIL_HISTORY_MAX } from '../common/constants';
import { companyDay } from '../common/company-time';
import type { ReminderSkipReason } from '../generated/prisma/client';
import type { ClientEventHistory } from '../reminders/reminder-history.service';

export type ClientEmailRow = {
  kind: 'PROFORMA' | 'DUE' | 'OVERDUE';
  /** PLANNED: waiting; SENT; SKIPPED (with words); NOT_DELIVERED (failed or outcome unknown). */
  state: 'PLANNED' | 'SENT' | 'SKIPPED' | 'NOT_DELIVERED';
  /** Fire time (planned or skipped) or the time it was sent, ISO. */
  at: string;
  /** How many contacts; names are never listed. */
  contacts: number;
  note: string | null;
};

export const NOTE_MAY_NOT_HAVE_ARRIVED = 'May not have arrived';
export const NOTE_NOT_DELIVERED = 'Could not be delivered';

/** The words for a skipped email, for the staff who read the sheet. */
export function skipNote(
  reason: ReminderSkipReason | null,
  sentWithoutLink = false,
): string | null {
  switch (reason) {
    case null:
      return null;
    case 'SUBJECT_CLOSED':
      return 'Paid before the reminder';
    case 'NO_DOCUMENT':
      return sentWithoutLink
        ? 'The proforma was sent without a link, so the client is not reminded'
        : 'No proforma was sent';
    case 'MAIL_OFF':
      return 'Email is not set up';
    case 'ALREADY_TODAY':
      return 'Already emailed today';
    case 'PAYMENT_PROCESSING':
      return 'A card payment was being confirmed';
    case 'RECORD_ARCHIVED':
      return 'The deal was archived';
    case 'LATE':
      return 'Not sent in time';
    case 'STALE':
    case 'RULE_CHANGED':
      return 'No longer planned';
    case 'NO_ACCESS':
    case 'RECIPIENT_INACTIVE':
      return 'Not sent';
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

type Cell = {
  at: Date;
  state: ClientEmailRow['state'];
  note: string | null;
};

function cellOf(
  event: ClientEventHistory['events'][number],
  sentWithoutLink: boolean,
): Cell {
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
        note: skipNote(event.skipReason, sentWithoutLink),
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

const STATE_RANK: Record<ClientEmailRow['state'], number> = {
  SENT: 0,
  NOT_DELIVERED: 1,
  PLANNED: 2,
  SKIPPED: 3,
};

export function clientEmailRows(input: {
  /** The live sent proforma of the period, if any. */
  proforma: {
    sentAt: Date | null;
    contactCount: number;
    linkUrl?: string | null;
  } | null;
  history: ClientEventHistory;
  /** The date reminders count from (YYYY-MM-DD). */
  dueDay: string;
  timeZone: string;
}): ClientEmailRow[] {
  const sentWithoutLink =
    input.proforma !== null &&
    input.proforma.sentAt !== null &&
    input.proforma.linkUrl === null;
  const groups = new Map<string, { kind: 'DUE' | 'OVERDUE'; cells: Cell[] }>();
  for (const event of input.history.events) {
    const day = companyDay(event.fireAt, input.timeZone);
    const kind = day <= input.dueDay ? 'DUE' : 'OVERDUE';
    const key = `${day}:${kind}`;
    const group = groups.get(key);
    const cell = cellOf(event, sentWithoutLink);
    if (group === undefined) groups.set(key, { kind, cells: [cell] });
    else group.cells.push(cell);
  }

  const rows: ClientEmailRow[] = [];
  for (const group of groups.values()) {
    const best = Math.min(...group.cells.map((cell) => STATE_RANK[cell.state]));
    const same = group.cells.filter((cell) => STATE_RANK[cell.state] === best);
    const first = same.reduce((a, b) => (a.at <= b.at ? a : b));
    rows.push({
      kind: group.kind,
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

  if (input.proforma !== null && input.proforma.sentAt !== null) {
    kept.push({
      kind: 'PROFORMA',
      state: 'SENT',
      at: input.proforma.sentAt.toISOString(),
      contacts: input.proforma.contactCount,
      note: null,
    });
  }
  return kept
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, CLIENT_EMAIL_HISTORY_MAX);
}
