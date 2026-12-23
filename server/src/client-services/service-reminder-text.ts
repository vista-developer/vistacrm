/**
 * The words of a service work reminder (plan 25, 5.6). Pure: no database, no
 * clock. Every line is for one recipient and names only what that recipient may
 * see: a client the recipient may not see is "a client".
 */
import {
  REMINDER_DIGEST_LINES,
  REMINDER_EMAIL_LINES,
} from '../common/constants';
import type { ReminderChannel } from '../generated/prisma/client';
import type { CheckedItem, ReminderMessage } from '../reminders/reminder.types';

export type WorkPhase = NonNullable<CheckedItem['phase']>;

export const SERVICES_OVERDUE_LINK = '/services?due=OVERDUE';
export const SERVICES_NEXT_7_LINK = '/services?due=NEXT_7_DAYS';
export const SERVICES_NEXT_30_LINK = '/services?due=NEXT_30_DAYS';
/** Further ahead than this many days, the list link widens to 30 days. */
const NEXT_WEEK_DAYS = 7;

/** Used when the recipient may not see the client. */
export const HIDDEN_CLIENT = 'a client';

export function workLink(id: string): string {
  return `/services?work=${id}`;
}

/** Whole days from `from` to `to` (YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
}

/** Where the due day stands against today. */
export function phaseOf(dueDay: string, today: string): WorkPhase {
  if (dueDay > today) return 'BEFORE';
  return dueDay === today ? 'TODAY' : 'OVERDUE';
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** "due in 3 days", "due today", "3 days late". */
export function dayWords(phase: WorkPhase, days: number): string {
  switch (phase) {
    case 'BEFORE':
      return `due in ${plural(days, 'day')}`;
    case 'TODAY':
      return 'due today';
    case 'OVERDUE':
      return `${plural(days, 'day')} late`;
    default: {
      const unreachable: never = phase;
      return unreachable;
    }
  }
}

/** One item on one line. A manager or an admin sees the assignee's name first. */
export function staffLine(input: {
  /** Set for a manager or an admin. */
  assigneeName: string | null;
  assigneeInactive: boolean;
  service: string;
  /** The client's name, or `HIDDEN_CLIENT`. */
  client: string;
  period: string;
  phase: WorkPhase;
  days: number;
  waitingForDocuments: boolean;
}): string {
  const parts = [
    input.service,
    input.client,
    input.period,
    dayWords(input.phase, input.days),
  ];
  if (input.waitingForDocuments) parts.push('waiting for documents');
  const line = parts.join(' \u00b7 ');
  if (input.assigneeName === null) return line;
  return `${input.assigneeName}${input.assigneeInactive ? ' (inactive)' : ''}: ${line}`;
}

/** The title of a message with one item: "VAT return filing for Acme is due today". */
export function singleTitle(input: {
  service: string;
  client: string;
  phase: WorkPhase;
  days: number;
}): string {
  const subject = `${input.service} for ${input.client}`;
  switch (input.phase) {
    case 'BEFORE':
      return `${subject} is due in ${plural(input.days, 'day')}`;
    case 'TODAY':
      return `${subject} is due today`;
    case 'OVERDUE':
      return `${subject} is ${plural(input.days, 'day')} late`;
    default: {
      const unreachable: never = input.phase;
      return unreachable;
    }
  }
}

type Entry = { phase: WorkPhase; days: number };

const PHASE_ORDER: readonly WorkPhase[] = ['BEFORE', 'TODAY', 'OVERDUE'];

/** "due in 3 days" when every one is the same distance away, else "due soon". */
function bucketWords(phase: WorkPhase, entries: readonly Entry[]): string {
  switch (phase) {
    case 'BEFORE': {
      const first = entries[0];
      const same =
        first !== undefined && entries.every((e) => e.days === first.days);
      return same && first !== undefined
        ? `due in ${plural(first.days, 'day')}`
        : 'due soon';
    }
    case 'TODAY':
      return 'due today';
    case 'OVERDUE':
      return 'late';
    default: {
      const unreachable: never = phase;
      return unreachable;
    }
  }
}

/**
 * "2 pieces of work due today", "2 pieces of work due in 3 days",
 * "4 pieces of work: 1 due today, 3 late".
 */
export function manyTitle(entries: readonly Entry[]): string {
  const total = entries.length;
  const noun = `${total} pieces of work`;
  const present = PHASE_ORDER.map((phase) => ({
    phase,
    items: entries.filter((entry) => entry.phase === phase),
  })).filter((bucket) => bucket.items.length > 0);
  const [only, ...rest] = present;
  if (only !== undefined && rest.length === 0) {
    return `${noun} ${bucketWords(only.phase, only.items)}`;
  }
  return `${noun}: ${present
    .map(
      (bucket) =>
        `${bucket.items.length} ${bucketWords(bucket.phase, bucket.items)}`,
    )
    .join(', ')}`;
}

/** The Services page filter for several items. */
export function listLink(entries: readonly Entry[]): string {
  const late = entries.some((entry) => entry.phase === 'OVERDUE');
  if (late && entries.every((entry) => entry.phase === 'OVERDUE')) {
    return SERVICES_OVERDUE_LINK;
  }
  const furthest = entries.reduce(
    (max, entry) =>
      entry.phase === 'BEFORE' ? Math.max(max, entry.days) : max,
    0,
  );
  const ahead =
    furthest > NEXT_WEEK_DAYS ? SERVICES_NEXT_30_LINK : SERVICES_NEXT_7_LINK;
  // Late work mixed with work not yet late: the page shows both, so nothing in the message is hidden.
  return late ? `${SERVICES_OVERDUE_LINK},${ahead.split('=')[1]}` : ahead;
}

/**
 * Two rules can fire for the same person, work and moment (the person doing the work who is also
 * an admin). The work is listed once, as the person's own when one of the items is.
 */
function oncePerWork(items: readonly CheckedItem[]): CheckedItem[] {
  const kept = new Map<string, CheckedItem>();
  for (const item of items) {
    const key = item.link ?? item.eventId;
    const seen = kept.get(key);
    if (
      seen === undefined ||
      (seen.role !== 'ASSIGNEE' && item.role === 'ASSIGNEE')
    ) {
      kept.set(key, item);
    }
  }
  return [...kept.values()];
}

/** One message for the items of one person that fire together (in the app or by email). */
export function renderStaffMessage(
  items: readonly CheckedItem[],
  channel: ReminderChannel,
): ReminderMessage {
  const sorted = oncePerWork(items).sort(
    (a, b) => a.sortKey - b.sortKey || (a.eventId < b.eventId ? -1 : 1),
  );
  const entries: Entry[] = sorted.map((item) => ({
    phase: item.phase ?? 'TODAY',
    days: item.days ?? 0,
  }));
  const limit =
    channel === 'EMAIL' ? REMINDER_EMAIL_LINES : REMINDER_DIGEST_LINES;
  const [only, ...others] = sorted;
  const alone = only !== undefined && others.length === 0;
  return {
    title: alone && only.title !== undefined ? only.title : manyTitle(entries),
    lines: sorted.slice(0, limit).map((item) => item.line),
    link: alone && only.link !== null ? only.link : listLink(entries),
    more: Math.max(sorted.length - limit, 0),
  };
}
