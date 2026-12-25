import type { ReminderChannel } from '../generated/prisma/client';
import type { Recipient as UserRecipient } from '../users/users.types';
import {
  processEvents,
  type DispatchPorts,
  type Settlement,
  type TakenEvent,
} from './reminder-dispatch';
import type {
  CheckResult,
  CheckedItem,
  NotificationChannel,
  ReminderMessage,
  ReminderResolver,
  RuleSpec,
} from './reminder.types';

const NOW = new Date('2026-12-22T04:30:00.000Z');
const COMPANY = 'c0000000-0000-4000-8000-000000000001';
const PERSON = 'a0000000-0000-4000-8000-000000000001';

function rule(extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id: 'rule-1',
    version: 1,
    timing: 'DAY_AT_TIME',
    offsetDays: 0,
    sendTime: '08:30',
    minutesBefore: null,
    offsetDaysList: [],
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

function person(extra: Partial<UserRecipient> = {}): UserRecipient {
  return {
    id: PERSON,
    companyId: COMPANY,
    name: 'Sara',
    email: 'sara@example.test',
    emailSignature: null,
    isActive: true,
    timeZone: 'Asia/Dubai',
    access: {} as UserRecipient['access'],
    ...extra,
  };
}

function event(id: string, extra: Partial<TakenEvent> = {}): TakenEvent {
  return {
    id,
    companyId: COMPANY,
    ruleId: 'rule-1',
    ruleVersion: 1,
    subject: 'FOLLOW_UP_DUE',
    subjectId: `s-${id}`,
    recipientId: PERSON,
    contactId: null,
    sendStartedAt: null,
    channel: 'IN_APP',
    fireAt: NOW,
    groupKey: null,
    dedupeKey: `key-${id}`,
    attempts: 1,
    ...extra,
  };
}

function item(eventId: string): CheckedItem {
  return {
    eventId,
    role: 'ASSIGNEE',
    timing: 'DAY_AT_TIME',
    offsetDays: 0,
    grouped: true,
    sortKey: 0,
    label: 'Call',
    time: null,
    line: `line-${eventId}`,
    assignee: { id: PERSON, name: 'Sara' },
    link: null,
  };
}

type Harness = {
  ports: DispatchPorts;
  settled: { id: string; settlement: Settlement }[];
  sent: { channel: ReminderChannel; message: ReminderMessage; key: string }[];
  logs: string[];
  rendered: CheckedItem[][];
};

function harness(
  options: {
    rule?: RuleSpec | null;
    recipient?: UserRecipient | null;
    check?: (eventId: string) => CheckResult;
    mail?: boolean;
    failing?: Set<ReminderChannel>;
    staleIds?: Set<string>;
  } = {},
): Harness {
  const settled: Harness['settled'] = [];
  const sent: Harness['sent'] = [];
  const logs: string[] = [];
  const rendered: CheckedItem[][] = [];
  const resolver: ReminderResolver = {
    subject: 'FOLLOW_UP_DUE',
    recipientRoles: ['ASSIGNEE', 'REPORTING_MANAGER'],
    hasOwnTime: true,
    changedSince: () => Promise.resolve([]),
    openIds: () => Promise.resolve([]),
    planFacts: () => Promise.resolve(null),
    check: (ref) =>
      Promise.resolve(
        options.check?.(ref.id) ?? { ok: true as const, item: item(ref.id) },
      ),
    render: (items) => {
      rendered.push(items);
      return {
        title: `${items.length} items`,
        lines: items.map((i) => i.line),
        link: '/follow-ups',
        more: 0,
      };
    },
  };
  const channels = (['IN_APP', 'EMAIL'] as const).map(
    (channel): NotificationChannel => ({
      channel,
      send: (message, _recipient, context) => {
        if (options.failing?.has(channel)) {
          return Promise.reject(
            Object.assign(new Error('boom to a@b.test'), {
              code: 'ECONNECTION',
            }),
          );
        }
        sent.push({ channel, message, key: context.dedupeKey });
        return Promise.resolve();
      },
    }),
  );
  const ports: DispatchPorts = {
    now: () => NOW,
    loadRule: () =>
      Promise.resolve(options.rule === undefined ? rule() : options.rule),
    loadRecipient: () =>
      Promise.resolve(
        options.recipient === undefined ? person() : options.recipient,
      ),
    loadContact: () => Promise.resolve(null),
    clientChannel: () => null,
    markSendStarted: () => Promise.resolve('STARTED' as const),
    clearSendStarted: () => Promise.resolve(),
    resolver: () => resolver,
    channel: (channel) => channels.find((c) => c.channel === channel) ?? null,
    mailConfigured: () => options.mail ?? true,
    settle: (e, settlement) => {
      settled.push({ id: e.id, settlement });
      return Promise.resolve(!(options.staleIds?.has(e.id) ?? false));
    },
    log: (message) => logs.push(message),
  };
  return { ports, settled, sent, logs, rendered };
}

function reasons(h: Harness): Record<string, string> {
  const result: Record<string, string> = {};
  for (const { id, settlement } of h.settled) {
    result[id] =
      settlement.kind === 'SKIPPED' ? settlement.reason : settlement.kind;
  }
  return result;
}

describe('processEvents', () => {
  it('sends a passing event and settles it as sent', async () => {
    const h = harness();
    const counts = await processEvents([event('e1')], h.ports);
    expect(counts.sent).toBe(1);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]?.key).toBe('key-e1');
    expect(h.settled[0]?.settlement).toEqual({ kind: 'SENT', at: NOW });
  });

  it('skips a finished subject and sends nothing', async () => {
    const h = harness({
      check: () => ({ ok: false, reason: 'SUBJECT_CLOSED' }),
    });
    const counts = await processEvents([event('e1')], h.ports);
    expect(counts.skipped).toBe(1);
    expect(counts.sent).toBe(0);
    expect(h.sent).toEqual([]);
    expect(reasons(h)).toEqual({ e1: 'SUBJECT_CLOSED' });
  });

  it.each([
    ['a rule switched off', rule({ isActive: false })],
    ['a rule changed since', rule({ version: 2 })],
    ['a rule deleted', null],
  ])('skips as RULE_CHANGED for %s', async (_name, stored) => {
    const h = harness({ rule: stored });
    await processEvents([event('e1')], h.ports);
    expect(reasons(h)).toEqual({ e1: 'RULE_CHANGED' });
    expect(h.sent).toEqual([]);
  });

  it('skips an event whose rule was deleted (ruleId null)', async () => {
    const h = harness();
    await processEvents([event('e1', { ruleId: null })], h.ports);
    expect(reasons(h)).toEqual({ e1: 'RULE_CHANGED' });
  });

  it('skips an inactive person, and one that is gone', async () => {
    const inactive = harness({ recipient: person({ isActive: false }) });
    await processEvents([event('e1')], inactive.ports);
    expect(reasons(inactive)).toEqual({ e1: 'RECIPIENT_INACTIVE' });

    const gone = harness({ recipient: null });
    await processEvents([event('e1')], gone.ports);
    expect(reasons(gone)).toEqual({ e1: 'NO_ACCESS' });

    const other = harness({ recipient: person({ companyId: 'another' }) });
    await processEvents([event('e1')], other.ports);
    expect(reasons(other)).toEqual({ e1: 'NO_ACCESS' });
  });

  it('skips an email as MAIL_OFF when mail is not set up, and logs ids only', async () => {
    const h = harness({ mail: false });
    await processEvents(
      [event('e1', { channel: 'EMAIL' }), event('e2', { channel: 'IN_APP' })],
      h.ports,
    );
    expect(reasons(h)).toEqual({ e1: 'MAIL_OFF', e2: 'SENT' });
    expect(h.logs).toEqual(['[reminders:dispatch] mail off event=e1']);
    expect(h.logs.join(' ')).not.toContain('example.test');
  });

  it('sends a group once, with only the items that pass', async () => {
    const h = harness({
      check: (id) =>
        id === 'e2'
          ? { ok: false, reason: 'SUBJECT_CLOSED' }
          : { ok: true, item: item(id) },
    });
    const group = { groupKey: 'g1' };
    const counts = await processEvents(
      [event('e1', group), event('e2', group), event('e3', group)],
      h.ports,
    );
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]?.key).toBe('g1:key-e1');
    expect(h.rendered[0]?.map((i) => i.eventId)).toEqual(['e1', 'e3']);
    expect(counts).toMatchObject({ sent: 2, skipped: 1 });
    expect(reasons(h)).toEqual({
      e1: 'SENT',
      e2: 'SUBJECT_CLOSED',
      e3: 'SENT',
    });
  });

  it('sends events that are not grouped one by one', async () => {
    const h = harness();
    await processEvents([event('e1'), event('e2')], h.ports);
    expect(h.sent.map((s) => s.key)).toEqual(['key-e1', 'key-e2']);
  });

  it('one channel failing leaves the other', async () => {
    const h = harness({ failing: new Set(['EMAIL']) });
    const counts = await processEvents(
      [
        event('mail', { channel: 'EMAIL', groupKey: 'g-mail' }),
        event('app', { channel: 'IN_APP', groupKey: 'g-app' }),
      ],
      h.ports,
    );
    expect(counts).toMatchObject({ sent: 1, retried: 1 });
    expect(reasons(h)).toEqual({ mail: 'RETRY', app: 'SENT' });
  });

  it('backs off after a failure and records a short error without the address', async () => {
    const h = harness({ failing: new Set(['IN_APP']) });
    await processEvents([event('e1', { attempts: 2 })], h.ports);
    const settlement = h.settled[0]?.settlement;
    expect(settlement).toEqual({
      kind: 'RETRY',
      nextAttemptAt: new Date(NOW.getTime() + 120_000),
      error: 'Error code=ECONNECTION',
    });
  });

  it('gives up with FAILED on the fifth attempt', async () => {
    const h = harness({ failing: new Set(['IN_APP']) });
    const counts = await processEvents([event('e1', { attempts: 5 })], h.ports);
    expect(counts.failed).toBe(1);
    expect(h.settled[0]?.settlement.kind).toBe('FAILED');
  });

  it('a check that throws is retried and does not stop the rest', async () => {
    const h = harness({
      check: (id) => {
        if (id === 'e1') throw new Error('database down');
        return { ok: true, item: item(id) };
      },
    });
    const counts = await processEvents([event('e1'), event('e2')], h.ports);
    expect(counts).toMatchObject({ retried: 1, sent: 1 });
  });

  it('ignores a write that finds a newer take', async () => {
    const h = harness({ staleIds: new Set(['e1']) });
    const counts = await processEvents([event('e1')], h.ports);
    expect(counts.stale).toBe(1);
    expect(counts.sent).toBe(0);
  });
});
