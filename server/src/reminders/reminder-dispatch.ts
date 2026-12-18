/**
 * The send-time work of the dispatcher (plan 17, 5.4), with every outside
 * thing behind `DispatchPorts`, so it runs with a fake resolver, channels and
 * clock. Each event is checked again against what is true now; the ones that
 * pass are sent, a group in one message; each event is then settled with a
 * guarded write that a later take can never be overwritten by.
 */
import { describeMailError } from '../common/errors/describe-error';
import type {
  ReminderChannel,
  ReminderSkipReason,
  ReminderSubject,
} from '../generated/prisma/client';
import { afterFailure, notificationKindFor, shortError } from './reminder-plan';
import type {
  CheckedItem,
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
  recipientId: string;
  channel: ReminderChannel;
  fireAt: Date;
  groupKey: string | null;
  dedupeKey: string;
  attempts: number;
};

export type Settlement =
  | { kind: 'SENT'; at: Date }
  | { kind: 'SKIPPED'; reason: ReminderSkipReason }
  | { kind: 'RETRY'; nextAttemptAt: Date; error: string }
  | { kind: 'FAILED'; error: string };

export interface DispatchPorts {
  now(): Date;
  loadRule(companyId: string, ruleId: string): Promise<RuleSpec | null>;
  loadRecipient(companyId: string, userId: string): Promise<Recipient | null>;
  resolver(subject: ReminderSubject): ReminderResolver | null;
  channel(channel: ReminderChannel): NotificationChannel | null;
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

type Passed = { event: TakenEvent; item: CheckedItem; recipient: Recipient };

type Evaluation =
  | { kind: 'PASS'; passed: Passed }
  | { kind: 'SKIP'; reason: ReminderSkipReason }
  | { kind: 'ERROR'; error: string };

function failureText(error: unknown): string {
  return shortError(describeMailError(error));
}

/** Checks one event in the order of plan 17, 5.4; the first "no" wins. */
async function evaluate(
  event: TakenEvent,
  ports: DispatchPorts,
  cache: {
    rules: Map<string, Promise<RuleSpec | null>>;
    recipients: Map<string, Promise<Recipient | null>>;
  },
): Promise<Evaluation> {
  try {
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
    return { kind: 'PASS', passed: { event, item: checked.item, recipient } };
  } catch (error) {
    return { kind: 'ERROR', error: failureText(error) };
  }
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
  const cache = {
    rules: new Map<string, Promise<RuleSpec | null>>(),
    recipients: new Map<string, Promise<Recipient | null>>(),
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
    const { event, recipient } = first;
    try {
      const resolver = ports.resolver(event.subject);
      const channel = ports.channel(event.channel);
      if (resolver === null || channel === null) {
        throw new Error('NoChannel');
      }
      const message = resolver.render(
        group.map((passed) => passed.item),
        recipient,
        event.channel,
      );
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
