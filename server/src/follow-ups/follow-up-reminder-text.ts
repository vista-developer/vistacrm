/**
 * The words of a follow-up reminder (plan 17, 5.5). Pure: no database, no
 * clock. Every line is for one recipient and only names what that recipient
 * may see at the moment of sending.
 */
import {
  REMINDER_DIGEST_LINES,
  REMINDER_EMAIL_LINES,
  type ReassignEntity,
} from '../common/constants';
import type { CheckedItem, ReminderMessage } from '../reminders/reminder.types';
import type { FollowUpType, ReminderChannel } from '../generated/prisma/client';

export const HIDDEN_RECORD = 'a record hidden from you';
export const FOLLOW_UPS_LINK = '/follow-ups';

export function typeLabel(type: FollowUpType): string {
  switch (type) {
    case 'CALL':
      return 'Call';
    case 'WHATSAPP':
      return 'WhatsApp';
    case 'EMAIL':
      return 'Email';
    case 'MEETING':
      return 'Meeting';
    case 'OTHER':
      return 'Follow-up';
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

export function entityLabel(entity: ReassignEntity): string {
  switch (entity) {
    case 'LEADS':
      return 'Lead';
    case 'ACCOUNTS':
      return 'Company';
    case 'CONTACTS':
      return 'Contact';
    case 'DEALS':
      return 'Deal';
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

/** The app page of a record; companies are shown under /companies. */
export function recordPath(entity: ReassignEntity, id: string): string {
  switch (entity) {
    case 'LEADS':
      return `/leads/${id}`;
    case 'ACCOUNTS':
      return `/companies/${id}`;
    case 'CONTACTS':
      return `/contacts/${id}`;
    case 'DEALS':
      return `/deals/${id}`;
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

/** "14:30" to "2:30 PM". */
export function clock12(clock: string): string {
  const [hours = '0', minutes = '00'] = clock.split(':');
  const hour = Number(hours);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return `${shown}:${minutes} ${suffix}`;
}

/** What one item says: label, record as the reader may see it, and the time. */
export function itemLine(input: {
  role: CheckedItem['role'];
  assigneeName: string;
  label: string;
  title: string | null;
  record: string;
  time: string | null;
}): string {
  const what =
    input.title === null ? input.label : `${input.label}: ${input.title}`;
  const parts = [
    what,
    input.record,
    ...(input.time === null ? [] : [input.time]),
  ];
  const line = parts.join(' · ');
  return input.role === 'REPORTING_MANAGER'
    ? `${input.assigneeName}: ${line}`
    : line;
}

type Bucket = 'TODAY' | 'OPEN' | 'COMING';

function bucketOf(item: CheckedItem): Bucket {
  if (item.offsetDays !== null && item.offsetDays > 0) return 'OPEN';
  if (item.offsetDays !== null && item.offsetDays < 0) return 'COMING';
  return 'TODAY';
}

const BUCKET_ORDER: readonly Bucket[] = ['TODAY', 'OPEN', 'COMING'];

function followUps(count: number): string {
  return `${count} follow-up${count === 1 ? '' : 's'}`;
}

function bucketWords(bucket: Bucket, items: readonly CheckedItem[]): string {
  switch (bucket) {
    case 'TODAY':
      return 'due today';
    case 'OPEN':
      return items.every((item) => item.offsetDays === 1)
        ? 'still open from yesterday'
        : 'still open';
    case 'COMING':
      return 'coming up';
    default: {
      const unreachable: never = bucket;
      return unreachable;
    }
  }
}

/** "3 follow-ups due today", or "5 follow-ups: 3 due today, 2 still open". */
function describeCounts(
  items: readonly CheckedItem[],
  subject: (count: number) => string,
): string {
  const present = BUCKET_ORDER.map((bucket) => ({
    bucket,
    items: items.filter((item) => bucketOf(item) === bucket),
  })).filter((entry) => entry.items.length > 0);
  const [only, ...rest] = present;
  if (only !== undefined && rest.length === 0) {
    return `${subject(only.items.length)} ${bucketWords(only.bucket, only.items)}`;
  }
  const parts = present.map(
    (entry) =>
      `${entry.items.length} ${bucketWords(entry.bucket, entry.items).replace('from yesterday', '').trim()}`,
  );
  return `${subject(items.length)}: ${parts.join(', ')}`;
}

function byMoment(a: CheckedItem, b: CheckedItem): number {
  return (
    BUCKET_ORDER.indexOf(bucketOf(a)) - BUCKET_ORDER.indexOf(bucketOf(b)) ||
    a.sortKey - b.sortKey ||
    (a.eventId < b.eventId ? -1 : 1)
  );
}

function singleTitle(item: CheckedItem): string {
  const base =
    item.time !== null
      ? `${item.label} at ${item.time}`
      : `${item.label} ${bucketOf(item) === 'TODAY' ? 'due today' : bucketOf(item) === 'OPEN' ? 'still open' : 'coming up'}`;
  return item.role === 'REPORTING_MANAGER'
    ? `${item.assignee.name}: ${base}`
    : base;
}

/**
 * One message for the checked items of one recipient and channel. A rule that
 * is not grouped has one item; its message is about that item alone.
 */
export function renderFollowUpMessage(
  items: readonly CheckedItem[],
  channel: ReminderChannel,
): ReminderMessage {
  const limit =
    channel === 'EMAIL' ? REMINDER_EMAIL_LINES : REMINDER_DIGEST_LINES;
  const sorted = [...items].sort(byMoment);
  const [first] = sorted;
  if (first === undefined) {
    return { title: 'Follow-ups', lines: [], link: FOLLOW_UPS_LINK, more: 0 };
  }
  if (sorted.length === 1 && !first.grouped) {
    return {
      title: singleTitle(first),
      lines: [first.line],
      link: first.link ?? FOLLOW_UPS_LINK,
      more: 0,
    };
  }

  const mine = sorted.filter((item) => item.role === 'ASSIGNEE');
  const team = sorted.filter((item) => item.role === 'REPORTING_MANAGER');
  const people = new Map(team.map((item) => [item.assignee.id, item.assignee]));
  let title: string;
  let link = FOLLOW_UPS_LINK;
  if (team.length === 0) {
    title = describeCounts(mine, followUps);
  } else if (mine.length === 0) {
    const [only, ...others] = [...people.values()];
    if (only !== undefined && others.length === 0) {
      title = describeCounts(
        team,
        (count) => `${only.name} has ${followUps(count)}`,
      );
      link = `${FOLLOW_UPS_LINK}?view=DUE&assignee=${only.id}`;
    } else {
      title = `${describeCounts(team, followUps)} on your team`;
      link = `${FOLLOW_UPS_LINK}?view=DUE`;
    }
  } else {
    title = `${followUps(sorted.length)} need attention`;
  }
  const lines = [...mine, ...team].map((item) => item.line);
  return {
    title,
    lines: lines.slice(0, limit),
    link,
    more: Math.max(lines.length - limit, 0),
  };
}
