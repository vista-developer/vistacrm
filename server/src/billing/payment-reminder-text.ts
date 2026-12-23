/**
 * The words of a payment reminder (plan 23, 5.6). Pure: no database, no clock.
 * Staff lines and titles, and the blocks of the client email. Every line is
 * for one recipient and names only what that recipient may see.
 */
import {
  REMINDER_DIGEST_LINES,
  REMINDER_EMAIL_LINES,
} from '../common/constants';
import { addLocalDays } from '../common/company-time';
import { longDate, money } from '../document-html/format';
import { Prisma, type ReminderChannel } from '../generated/prisma/client';
import type {
  CheckedItem,
  ClientCheckedItem,
  PaymentClientBlock,
  PaymentClientMessage,
  ReminderMessage,
} from '../reminders/reminder.types';

export type PaymentPhase = NonNullable<CheckedItem['phase']>;

export const BILLING_OVERDUE_LINK = '/billing?due=OVERDUE';
export const BILLING_SOON_LINK = '/billing?due=NEXT_30_DAYS';

export function cycleLink(id: string): string {
  return `/billing?cycle=${id}`;
}

/** The later of two company dates (YYYY-MM-DD), which compare as text. */
export function laterDay(a: string, b: string | null): string {
  return b !== null && b > a ? b : a;
}

/** Whole days from `from` to `to` (YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
}

/** Where the day reminders count from stands against today. */
export function phaseOf(dueDay: string, today: string): PaymentPhase {
  if (dueDay > today) return 'BEFORE';
  return dueDay === today ? 'TODAY' : 'OVERDUE';
}

/** A period in words: its dates, or "One-time" for work billed once. */
export function periodText(
  start: string,
  end: string | null,
  oneTime: boolean,
): string {
  if (oneTime || end === null) return 'One-time';
  return `${longDate(start)} to ${longDate(end)}`;
}

/** The same period inside a sentence for the client. */
export function clientPeriodText(
  start: string,
  end: string | null,
  oneTime: boolean,
): string {
  if (oneTime || end === null) return 'our services';
  return `${longDate(start)} to ${longDate(end)}`;
}

/** What one item says; a manager or an admin sees the owner's name first. */
export function staffLine(input: {
  /** Set for a manager or an admin. */
  ownerName: string | null;
  company: string;
  period: string;
  outstanding: string;
  currency: string;
  dueDay: string;
  daysLate: number;
}): string {
  const late =
    input.daysLate > 0
      ? ` (${input.daysLate} day${input.daysLate === 1 ? '' : 's'} late)`
      : '';
  const line = `${input.company} · ${input.period} · ${money(input.outstanding, input.currency)} still to pay · due ${longDate(input.dueDay)}${late}`;
  return input.ownerName === null ? line : `${input.ownerName}: ${line}`;
}

const PHASE_ORDER: readonly PaymentPhase[] = ['BEFORE', 'TODAY', 'OVERDUE'];

function phaseWords(phase: PaymentPhase): string {
  switch (phase) {
    case 'BEFORE':
      return 'due soon';
    case 'TODAY':
      return 'due today';
    case 'OVERDUE':
      return 'overdue';
    default: {
      const unreachable: never = phase;
      return unreachable;
    }
  }
}

/** "2 payments due today", "3 payments overdue", "5 payments: 2 due today, 3 overdue". */
export function staffTitle(phases: readonly PaymentPhase[]): string {
  const present = PHASE_ORDER.map((phase) => ({
    phase,
    count: phases.filter((entry) => entry === phase).length,
  })).filter((entry) => entry.count > 0);
  const total = phases.length;
  const noun = `${total} payment${total === 1 ? '' : 's'}`;
  const [only, ...rest] = present;
  if (only !== undefined && rest.length === 0) {
    return `${noun} ${phaseWords(only.phase)}`;
  }
  return `${noun}: ${present
    .map((entry) => `${entry.count} ${phaseWords(entry.phase)}`)
    .join(', ')}`;
}

/** One message for the staff items that fire together (in app or by email). */
export function renderStaffMessage(
  items: readonly CheckedItem[],
  channel: ReminderChannel,
): ReminderMessage {
  const sorted = [...items].sort(
    (a, b) => a.sortKey - b.sortKey || (a.eventId < b.eventId ? -1 : 1),
  );
  const phases = sorted.map((item) => item.phase ?? 'TODAY');
  const limit =
    channel === 'EMAIL' ? REMINDER_EMAIL_LINES : REMINDER_DIGEST_LINES;
  const [only, ...others] = sorted;
  let link = BILLING_SOON_LINK;
  if (only !== undefined && others.length === 0 && only.link !== null) {
    link = only.link;
  } else if (phases.includes('OVERDUE')) {
    link = BILLING_OVERDUE_LINK;
  }
  return {
    title: staffTitle(phases),
    lines: sorted.slice(0, limit).map((item) => item.line),
    link,
    more: Math.max(sorted.length - limit, 0),
  };
}

/** One period in the client email; money is already text. */
export function clientBlock(input: {
  phase: PaymentPhase;
  proformaNumber: string;
  period: string;
  /** The date shown for "was due on": the day reminders count from. */
  dueDay: string;
  outstanding: string;
  total: string;
  paidAmount: string;
  currency: string;
  link: string;
  canPay: boolean;
  bank: PaymentClientBlock['bank'];
}): PaymentClientBlock {
  const part = new Prisma.Decimal(input.paidAmount).gt(0);
  return {
    kind: input.phase === 'OVERDUE' ? 'OVERDUE' : 'DUE',
    proformaNumber: input.proformaNumber,
    period: input.period,
    dueDate: longDate(input.dueDay),
    amount: money(input.outstanding, input.currency),
    total: part ? money(input.total, input.currency) : null,
    link: input.link,
    canPay: input.canPay,
    bank: input.bank,
  };
}

/**
 * The client message for one contact: blocks oldest first. Reply-to is the
 * deal owner when they are active and own every period in the message,
 * else the company's profile email.
 */
export function renderClientMessage(
  items: readonly ClientCheckedItem[],
): PaymentClientMessage {
  const sorted = items
    .flatMap((item) => (item.template === 'PAYMENT_REMINDER' ? [item] : []))
    .sort((a, b) => a.sortKey - b.sortKey || (a.eventId < b.eventId ? -1 : 1));
  const first = sorted[0];
  const owners = new Set(sorted.map((item) => item.owner?.id ?? null));
  const sharedOwner =
    owners.size === 1 && first !== undefined ? first.owner : null;
  return {
    template: 'PAYMENT_REMINDER',
    company: first?.company ?? '',
    replyTo: sharedOwner?.email ?? first?.companyEmail ?? null,
    blocks: sorted.map((item) => item.block),
  };
}

/** Day `n` after the due day, for the period sheet's "planned" notes. */
export function dayAfterDue(dueDay: string, n: number): string {
  return addLocalDays(dueDay, n);
}
