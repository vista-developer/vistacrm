/**
 * The send-time work of the dispatcher (plan 17, 5.4), with every outside
 * thing behind `DispatchPorts`, so it runs with a fake resolver, channels and
 * clock. Each event is checked again against what is true now; the ones that
 * pass are sent, a group in one message; each event is then settled with a
 * guarded write that a later take can never be overwritten by.
 */
import { describeMailError } from '../common/errors/describe-error';
import { mailOutcome } from '../mail/mail-outcome';
import type {
  ReminderChannel,
  ReminderSkipReason,
  ReminderSubject,
} from '../generated/prisma/client';
import { afterFailure, notificationKindFor, shortError } from './reminder-plan';
import type {
  CheckedItem,
  ClientChannel,
  ClientCheckedItem,
  ContactRecipient,
  NotificationChannel,
  Recipient,
  ReminderResolver,
  RuleSpec,
} from './reminder.types';

/** An event the dispatcher has taken (`attempts` already counts this take). */
export type TakenEvent = {
  id: string;
  companyId: string;
  ruleId: string | null;
  ruleVersion: number;
  subject: ReminderSubject;
  subjectId: string | null;
  /** Null for an event to a client contact. */
  recipientId: string | null;
  contactId: string | null;
  channel: ReminderChannel;
  fireAt: Date;
  groupKey: string | null;
  dedupeKey: string;
  attempts: number;
  /** Client emails: set before the mail server is spoken to (plan 23, 5.9). */
  sendStartedAt: Date | null;
};

/** What the guarded "about to send" write found (plan 23, 5.9, 5.11). */
export type SendStart = 'STARTED' | 'ALREADY_TODAY' | 'STALE';

/** The error an event ends with when a client email may have gone out. */
export const MAIL_UNKNOWN = 'MAIL_UNKNOWN';

export type Settlement =
  | { kind: 'SENT'; at: Date }
  | { kind: 'SKIPPED'; reason: ReminderSkipReason }
  | { kind: 'RETRY'; nextAttemptAt: Date; error: string }
  | { kind: 'FAILED'; error: string };

export interface DispatchPorts {
  now(): Date;
  loadRule(companyId: string, ruleId: string): Promise<RuleSpec | null>;
  loadRecipient(companyId: string, userId: string): Promise<Recipient | null>;
  loadContact(
    companyId: string,
    contactId: string,
  ): Promise<ContactRecipient | null>;
  resolver(subject: ReminderSubject): ReminderResolver | null;
  channel(channel: ReminderChannel): NotificationChannel | null;
  clientChannel(): ClientChannel | null;
  /**
   * One guarded step for a client email, under a lock for the contact and
   * period: no other event of the same period and contact was sent, or
   * started, on the same company day (`ALREADY_TODAY`), then
   * `sendStartedAt` is set (`UPDATE ... WHERE id AND status = 'PENDING' AND
   * attempts = event.attempts AND sendStartedAt IS NULL`; `STALE` when it
   * matched nothing).
   */
  markSendStarted(event: TakenEvent): Promise<SendStart>;
  /** The mail server was never reached: the event may be tried again. */
  clearSendStarted(event: TakenEvent): Promise<void>;
  mailConfigured(): boolean;
  /**
   * `UPDATE ... WHERE id AND status = 'PENDING' AND attempts = event.attempts`.
   * False when a newer take owns the event now.
   */
  settle(event: TakenEvent, settlement: Settlement): Promise<boolean>;
  /** Ids, codes and counts only. */
  log(message: string): void;
}

export type DispatchCounts = {
  sent: number;
  skipped: number;
  failed: number;
  retried: number;
  /** Writes that found a newer take and changed nothing. */
  stale: number;
};

export function emptyCounts(): DispatchCounts {
  return { sent: 0, skipped: 0, failed: 0, retried: 0, stale: 0 };
}

type PassedUser = {
  kind: 'USER';
  event: TakenEvent;
  item: CheckedItem;
  recipient: Recipient;
};
type PassedContact = {
  kind: 'CONTACT';
  event: TakenEvent;
  item: ClientCheckedItem;
  contact: ContactRecipient;
};
type Passed = PassedUser | PassedContact;

type Evaluation =
  | { kind: 'PASS'; passed: Passed }
  | { kind: 'SKIP'; reason: ReminderSkipReason }
  | { kind: 'ERROR'; error: string }
  /** A client email that may already have gone out: never sent again. */
  | { kind: 'UNKNOWN' };

type Cache = {
  rules: Map<string, Promise<RuleSpec | null>>;
  recipients: Map<string, Promise<Recipient | null>>;
  contacts: Map<string, Promise<ContactRecipient | null>>;
};

function failureText(error: unknown): string {
  return shortError(describeMailError(error));
}

/** Checks one event in the order of plan 17, 5.4; the first "no" wins. */
async function evaluate(
  event: TakenEvent,
  ports: DispatchPorts,
  cache: Cache,
): Promise<Evaluation> {
  try {
    if (event.contactId !== null && event.sendStartedAt !== null) {
      return { kind: 'UNKNOWN' };
    }
    if (event.ruleId === null || event.subjectId === null) {
      return {
        kind: 'SKIP',
        reason: event.ruleId === null ? 'RULE_CHANGED' : 'SUBJECT_CLOSED',
      };
    }
    const ruleKey = `${event.companyId}:${event.ruleId}`;
    let rulePromise = cache.rules.get(ruleKey);
    if (rulePromise === undefined) {
      rulePromise = ports.loadRule(event.companyId, event.ruleId);
      cache.rules.set(ruleKey, rulePromise);
    }
    const rule = await rulePromise;
    if (rule === null || !rule.isActive || rule.version !== event.ruleVersion) {
      return { kind: 'SKIP', reason: 'RULE_CHANGED' };
    }

    if (event.contactId !== null) {
      return await evaluateContact(event, event.contactId, rule, ports, cache);
    }
    if (event.recipientId === null)
      return { kind: 'ERROR', error: 'NoRecipient' };

    const personKey = `${event.companyId}:${event.recipientId}`;
    let personPromise = cache.recipients.get(personKey);
    if (personPromise === undefined) {
      personPromise = ports.loadRecipient(event.companyId, event.recipientId);
      cache.recipients.set(personKey, personPromise);
    }
    const recipient = await personPromise;
    if (recipient === null || recipient.companyId !== event.companyId) {
      return { kind: 'SKIP', reason: 'NO_ACCESS' };
    }
    if (!recipient.isActive) {
      return { kind: 'SKIP', reason: 'RECIPIENT_INACTIVE' };
    }

    const resolver = ports.resolver(event.subject);
    if (resolver === null) {
      return { kind: 'ERROR', error: 'NoResolver' };
    }
    const checked = await resolver.check(
      {
        id: event.id,
        companyId: event.companyId,
        subject: event.subject,
        subjectId: event.subjectId,
        rule,
        recipientId: event.recipientId,
        channel: event.channel,
        fireAt: event.fireAt,
      },
      recipient,
      ports.now(),
    );
    if (!checked.ok) return { kind: 'SKIP', reason: checked.reason };

    if (event.channel === 'EMAIL' && !ports.mailConfigured()) {
      ports.log(`[reminders:dispatch] mail off event=${event.id}`);
      return { kind: 'SKIP', reason: 'MAIL_OFF' };
    }
    return {
      kind: 'PASS',
      passed: { kind: 'USER', event, item: checked.item, recipient },
    };
  } catch (error) {
    return { kind: 'ERROR', error: failureText(error) };
  }
}

/**
 * A client contact event (plan 23, 5.4 and 5.9): the contact is loaded
 * as the system, the resolver checks the period and the contact, and the
 * one-a-day rule is applied just before sending.
 */
async function evaluateContact(
  event: TakenEvent,
  contactId: string,
  rule: RuleSpec,
  ports: DispatchPorts,
  cache: Cache,
): Promise<Evaluation> {
  if (event.subjectId === null) {
    return { kind: 'SKIP', reason: 'SUBJECT_CLOSED' };
  }
  const resolver = ports.resolver(event.subject);
  if (
    resolver === null ||
    resolver.checkContact === undefined ||
    resolver.renderForContact === undefined
  ) {
    return { kind: 'ERROR', error: 'NoResolver' };
  }
  const key = `${event.companyId}:${contactId}`;
  let contactPromise = cache.contacts.get(key);
  if (contactPromise === undefined) {
    contactPromise = ports.loadContact(event.companyId, contactId);
    cache.contacts.set(key, contactPromise);
  }
  const contact = await contactPromise;
  const checked = await resolver.checkContact(
    {
      id: event.id,
      companyId: event.companyId,
      subject: event.subject,
      subjectId: event.subjectId,
      rule,
      recipientId: null,
      contactId,
      channel: event.channel,
      fireAt: event.fireAt,
    },
    contact,
    ports.now(),
  );
  if (!checked.ok) return { kind: 'SKIP', reason: checked.reason };
  if (contact === null || contact.companyId !== event.companyId) {
    return { kind: 'SKIP', reason: 'STALE' };
  }
  if (!ports.mailConfigured()) {
    ports.log(`[reminders:dispatch] mail off event=${event.id}`);
    return { kind: 'SKIP', reason: 'MAIL_OFF' };
  }
  return {
    kind: 'PASS',
    passed: { kind: 'CONTACT', event, item: checked.item, contact },
  };
}

async function settle(
  ports: DispatchPorts,
  counts: DispatchCounts,
  event: TakenEvent,
  settlement: Settlement,
): Promise<void> {
  let applied: boolean;
  try {
    applied = await ports.settle(event, settlement);
  } catch (error) {
    ports.log(
      `[reminders:dispatch] settle failed event=${event.id} ${failureText(error)}`,
    );
    return;
  }
  if (!applied) {
    counts.stale += 1;
    return;
  }
  switch (settlement.kind) {
    case 'SENT':
      counts.sent += 1;
      break;
    case 'SKIPPED':
      counts.skipped += 1;
      break;
    case 'RETRY':
      counts.retried += 1;
      break;
    case 'FAILED':
      counts.failed += 1;
      break;
    default: {
      const unreachable: never = settlement;
      return unreachable;
    }
  }
}

async function settleFailure(
  ports: DispatchPorts,
  counts: DispatchCounts,
  event: TakenEvent,
  error: string,
): Promise<void> {
  const outcome = afterFailure(event.attempts, ports.now());
  await settle(
    ports,
    counts,
    event,
    outcome.status === 'FAILED'
      ? { kind: 'FAILED', error }
      : { kind: 'RETRY', nextAttemptAt: outcome.nextAttemptAt, error },
  );
}

/**
 * Checks, sends and settles taken events. One failure never stops the rest:
 * a throwing check or channel is recorded on its own events only.
 */
export async function processEvents(
  events: readonly TakenEvent[],
  ports: DispatchPorts,
): Promise<DispatchCounts> {
  const counts = emptyCounts();
  const cache: Cache = {
    rules: new Map<string, Promise<RuleSpec | null>>(),
    recipients: new Map<string, Promise<Recipient | null>>(),
    contacts: new Map<string, Promise<ContactRecipient | null>>(),
  };
  const groups = new Map<string, Passed[]>();
  for (const event of events) {
    const evaluation = await evaluate(event, ports, cache);
    switch (evaluation.kind) {
      case 'SKIP':
        await settle(ports, counts, event, {
          kind: 'SKIPPED',
          reason: evaluation.reason,
        });
        break;
      case 'ERROR':
        await settleFailure(ports, counts, event, evaluation.error);
        break;
      case 'UNKNOWN':
        await settle(ports, counts, event, {
          kind: 'FAILED',
          error: MAIL_UNKNOWN,
        });
        break;
      case 'PASS': {
        const key = event.groupKey ?? `single:${event.id}`;
        const group = groups.get(key);
        if (group === undefined) groups.set(key, [evaluation.passed]);
        else group.push(evaluation.passed);
        break;
      }
      default: {
        const unreachable: never = evaluation;
        return unreachable;
      }
    }
  }

  for (const [key, group] of groups) {
    const first = group[0];
    if (first === undefined) continue;
    if (first.kind === 'CONTACT') {
      await sendToContact(
        ports,
        counts,
        group.filter(
          (passed): passed is PassedContact => passed.kind === 'CONTACT',
        ),
      );
      continue;
    }
    const { event, recipient } = first;
    const items = group.flatMap((passed) =>
      passed.kind === 'USER' ? [passed.item] : [],
    );
    try {
      const resolver = ports.resolver(event.subject);
      const channel = ports.channel(event.channel);
      if (resolver === null || channel === null) {
        throw new Error('NoChannel');
      }
      const message = resolver.render(items, recipient, event.channel);
      await channel.send(message, recipient, {
        // A group key alone would hide a later part of the same group (a
        // follow-up added in the grace time, or a split retry): the key names
        // this set, and stays the same when exactly this set is tried again.
        dedupeKey:
          event.groupKey === null
            ? event.dedupeKey
            : `${key}:${
                group.map((passed) => passed.event.dedupeKey).sort()[0]
              }`,
        kind: notificationKindFor(event.subject),
      });
    } catch (error) {
      const text = failureText(error);
      for (const passed of group) {
        await settleFailure(ports, counts, passed.event, text);
      }
      continue;
    }
    const at = ports.now();
    for (const passed of group) {
      await settle(ports, counts, passed.event, { kind: 'SENT', at });
    }
  }
  return counts;
}

/**
 * One email to one client contact for everything of theirs that fires at the
 * same moment (plan 23, 5.9). At most once: each event is marked
 * `sendStartedAt` before the mail server is spoken to, and an event that
 * finds another one of the same contact and period already sent that day is
 * skipped. A throw that left the mail server unreached clears the mark and
 * retries with the usual back-off; a refusal fails the events; anything else
 * may have been delivered, so it is never sent again.
 */
async function sendToContact(
  ports: DispatchPorts,
  counts: DispatchCounts,
  group: readonly PassedContact[],
): Promise<void> {
  const live: PassedContact[] = [];
  for (const passed of group) {
    let start: SendStart;
    try {
      start = await ports.markSendStarted(passed.event);
    } catch (error) {
      await settleFailure(ports, counts, passed.event, failureText(error));
      continue;
    }
    switch (start) {
      case 'STARTED':
        live.push(passed);
        break;
      case 'ALREADY_TODAY':
        await settle(ports, counts, passed.event, {
          kind: 'SKIPPED',
          reason: 'ALREADY_TODAY',
        });
        break;
      case 'STALE':
        counts.stale += 1;
        break;
      default: {
        const unreachable: never = start;
        return unreachable;
      }
    }
  }
  const first = live[0];
  if (first === undefined) return;

  const release = async (error: string): Promise<void> => {
    for (const passed of live) {
      try {
        await ports.clearSendStarted(passed.event);
      } catch (inner) {
        ports.log(
          `[reminders:dispatch] clear failed event=${passed.event.id} ${failureText(inner)}`,
        );
      }
      await settleFailure(ports, counts, passed.event, error);
    }
  };

  const resolver = ports.resolver(first.event.subject);
  const channel = ports.clientChannel();
  let message: ReturnType<NonNullable<ReminderResolver['renderForContact']>>;
  try {
    if (
      resolver === null ||
      resolver.renderForContact === undefined ||
      channel === null
    ) {
      throw new Error('NoChannel');
    }
    message = resolver.renderForContact(
      live.map((passed) => passed.item),
      first.contact,
    );
  } catch (error) {
    // Nothing reached the mail server.
    await release(failureText(error));
    return;
  }
  try {
    await channel.send(message, first.contact);
  } catch (error) {
    const text = failureText(error);
    ports.log(
      `[reminders:dispatch] client mail failed event=${first.event.id} ${text}`,
    );
    const outcome = mailOutcome(error);
    switch (outcome) {
      case 'NOT_SENT':
        await release(text);
        return;
      case 'REFUSED':
        for (const passed of live) {
          await settle(ports, counts, passed.event, {
            kind: 'FAILED',
            error: text,
          });
        }
        return;
      case 'UNKNOWN':
        for (const passed of live) {
          await settle(ports, counts, passed.event, {
            kind: 'FAILED',
            error: MAIL_UNKNOWN,
          });
        }
        return;
      default: {
        const unreachable: never = outcome;
        return unreachable;
      }
    }
  }
  const at = ports.now();
  for (const passed of live) {
    await settle(ports, counts, passed.event, { kind: 'SENT', at });
  }
}
