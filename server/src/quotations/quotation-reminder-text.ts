/**
 * The words of the quotation reminders (plan 19, 5.7). Pure: no database, no
 * clock. A line names the quotation number, the deal title and the total only.
 */
import {
  REMINDER_DIGEST_LINES,
  REMINDER_EMAIL_LINES,
} from '../common/constants';
import type { ReminderChannel } from '../generated/prisma/client';
import { money } from '../document-html/format';
import type { CheckedItem, ReminderMessage } from '../reminders/reminder.types';

export const QUOTATIONS_LINK = '/quotations';

export type QuotationReminderKind = 'EXPIRY' | 'NO_RESPONSE';

function days(count: number): string {
  return `${count} day${count === 1 ? '' : 's'}`;
}

/** "QT-2026-0001 v1 · Deal title · AED 5,250.00", with "Owner: " in front for a manager. */
export function quotationLine(input: {
  role: CheckedItem['role'];
  ownerName: string;
  number: string;
  version: number;
  dealTitle: string;
  total: string;
  currency: string;
  /** No-response only: whole days since it was sent. */
  sentDaysAgo: number | null;
}): string {
  const parts = [
    `${input.number} v${input.version}`,
    input.dealTitle,
    input.sentDaysAgo === null
      ? money(input.total, input.currency)
      : `sent ${input.sentDaysAgo === 0 ? 'today' : `${days(input.sentDaysAgo)} ago`}`,
  ];
  const line = parts.join(' · ');
  return input.role === 'REPORTING_MANAGER'
    ? `${input.ownerName}: ${line}`
    : line;
}

function expiryTitle(items: readonly CheckedItem[]): string {
  const [first] = items;
  if (items.length === 1 && first !== undefined) {
    const before = first.offsetDays !== null ? -first.offsetDays : 0;
    if (before <= 0) return 'Quotation expires today';
    return `Quotation expires in ${days(before)}`;
  }
  return `${items.length} quotations are about to expire`;
}

function noResponseTitle(items: readonly CheckedItem[]): string {
  return items.length === 1
    ? 'No answer on a quotation'
    : `No answer on ${items.length} quotations`;
}

export function renderQuotationMessage(
  kind: QuotationReminderKind,
  items: readonly CheckedItem[],
  channel: ReminderChannel,
): ReminderMessage {
  const limit =
    channel === 'EMAIL' ? REMINDER_EMAIL_LINES : REMINDER_DIGEST_LINES;
  const sorted = [...items].sort(
    (a, b) => a.sortKey - b.sortKey || (a.eventId < b.eventId ? -1 : 1),
  );
  const [first] = sorted;
  const title =
    kind === 'EXPIRY' ? expiryTitle(sorted) : noResponseTitle(sorted);
  const lines = sorted.map((item) => item.line);
  return {
    title,
    lines: lines.slice(0, limit),
    link: sorted.length === 1 && first?.link ? first.link : QUOTATIONS_LINK,
    more: Math.max(lines.length - limit, 0),
  };
}
