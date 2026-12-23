import {
  MAIL_UNKNOWN,
  processEvents,
  type DispatchPorts,
  type SendStart,
  type Settlement,
  type TakenEvent,
} from './reminder-dispatch';
import type {
  ClientCheckedItem,
  ClientReminderMessage,
  ContactRecipient,
  ReminderResolver,
  RuleSpec,
} from './reminder.types';

const NOW = new Date('2027-01-12T05:00:00.000Z');
const COMPANY = 'c0000000-0000-4000-8000-000000000001';

const RULE: RuleSpec = {
  id: 'rule-1',
  version: 1,
  timing: 'DAYS_AT_TIME',
  offsetDays: null,
  sendTime: '09:00',
  minutesBefore: null,
  offsetDaysList: [0],
  channels: ['EMAIL'],
  recipientRoles: ['CLIENT_BILLING_CONTACTS'],
  grouped: true,
  isActive: true,
};

const CONTACT: ContactRecipient = {
  id: 'ct1',
  companyId: COMPANY,
  accountId: 'acc',
  name: 'Lee',
  email: 'lee@client.test',
  isBillingContact: true,
  isDocumentsContact: false,
  isPrimary: false,
  archived: false,
};

function event(id: string, extra: Partial<TakenEvent> = {}): TakenEvent {
  return {
    id,
    companyId: COMPANY,
    ruleId: 'rule-1',
    ruleVersion: 1,
    subject: 'PAYMENT_DUE',
    subjectId: `cy-${id}`,
    recipientId: null,
    contactId: 'ct1',
    sendStartedAt: null,
    channel: 'EMAIL',
    fireAt: NOW,
    groupKey: 'g',
    dedupeKey: `key-${id}`,
    attempts: 1,
    ...extra,
  };
}

function clientItem(
  eventId: string,
  kind: 'DUE' | 'OVERDUE',
): ClientCheckedItem {
  return {
    template: 'PAYMENT_REMINDER',
    eventId,
    sortKey: 0,
    company: 'Firm',
    companyEmail: null,
    owner: null,
    block: {
      kind,
      proformaNumber: `PF-${eventId}`,
      period: 'p',
      dueDate: 'd',
      amount: 'AED 1',
      total: null,
      link: 'https://x.test',
      canPay: false,
      bank: null,
    },
  };
}

type Setup = {
  start?: (e: TakenEvent) => SendStart;
  sendError?: Error;
  mail?: boolean;
  kinds?: Record<string, 'DUE' | 'OVERDUE'>;
};

function setup(o: Setup = {}) {
  const settled: { id: string; s: Settlement }[] = [];
  const messages: ClientReminderMessage[] = [];
  const cleared: string[] = [];
  const marked: string[] = [];
  const resolver: ReminderResolver = {
    subject: 'PAYMENT_DUE',
    recipientRoles: ['OWNER'],
    hasOwnTime: false,
    changedSince: () => Promise.resolve([]),
    openIds: () => Promise.resolve([]),
    planFacts: () => Promise.resolve(null),
    check: () =>
      Promise.resolve({ ok: false as const, reason: 'STALE' as const }),
    render: () => ({ title: '', lines: [], link: '', more: 0 }),
    checkContact: (ref) =>
      Promise.resolve({
        ok: true as const,
        item: clientItem(ref.id, o.kinds?.[ref.id] ?? 'DUE'),
      }),
    renderForContact: (items) => ({
      template: 'PAYMENT_REMINDER',
      company: 'Firm',
      replyTo: null,
      blocks: items.flatMap((i) =>
        i.template === 'PAYMENT_REMINDER' ? [i.block] : [],
      ),
    }),
  };
  const ports: DispatchPorts = {
    now: () => NOW,
    loadRule: () => Promise.resolve(RULE),
    loadRecipient: () => Promise.resolve(null),
    loadContact: () => Promise.resolve(CONTACT),
    resolver: () => resolver,
    channel: () => null,
    clientChannel: () => ({
      send: (message) => {
        if (o.sendError !== undefined) return Promise.reject(o.sendError);
        messages.push(message);
        return Promise.resolve();
      },
    }),
    markSendStarted: (e) => {
      marked.push(e.id);
      return Promise.resolve(o.start?.(e) ?? 'STARTED');
    },
    clearSendStarted: (e) => {
      cleared.push(e.id);
      return Promise.resolve();
    },
    mailConfigured: () => o.mail ?? true,
    settle: (e, s) => {
      settled.push({ id: e.id, s });
      return Promise.resolve(true);
    },
    log: () => undefined,
  };
  return { ports, settled, messages, cleared, marked };
}

describe('processEvents for client contacts', () => {
  it('marks the send before sending, then settles as sent', async () => {
    const h = setup();
    const counts = await processEvents([event('e1')], h.ports);
    expect(h.marked).toEqual(['e1']);
    expect(h.messages).toHaveLength(1);
    expect(counts.sent).toBe(1);
  });

  it('sends one message for a mixed due and overdue group', async () => {
    const h = setup({ kinds: { e1: 'DUE', e2: 'OVERDUE' } });
    await processEvents([event('e1'), event('e2')], h.ports);
    expect(h.messages).toHaveLength(1);
    const first = h.messages[0];
    expect(
      first?.template === 'PAYMENT_REMINDER'
        ? first.blocks.map((b) => b.kind).sort()
        : [],
    ).toEqual(['DUE', 'OVERDUE']);
  });

  it('never resends an event that was marked before a crash', async () => {
    const h = setup();
    const counts = await processEvents(
      [event('e1', { sendStartedAt: NOW })],
      h.ports,
    );
    expect(h.messages).toEqual([]);
    expect(h.marked).toEqual([]);
    expect(counts.failed).toBe(1);
    expect(h.settled[0]?.s).toEqual({ kind: 'FAILED', error: MAIL_UNKNOWN });
  });

  it('skips as ALREADY_TODAY when another mail went the same day', async () => {
    const h = setup({ start: () => 'ALREADY_TODAY' });
    await processEvents([event('e1')], h.ports);
    expect(h.messages).toEqual([]);
    expect(h.settled[0]?.s).toEqual({
      kind: 'SKIPPED',
      reason: 'ALREADY_TODAY',
    });
  });

  it('counts a lost mark as stale and sends nothing', async () => {
    const h = setup({ start: () => 'STALE' });
    const counts = await processEvents([event('e1')], h.ports);
    expect(counts.stale).toBe(1);
    expect(h.messages).toEqual([]);
  });

  it('skips as MAIL_OFF before marking when mail is off', async () => {
    const h = setup({ mail: false });
    await processEvents([event('e1')], h.ports);
    expect(h.marked).toEqual([]);
    expect(h.settled[0]?.s).toEqual({ kind: 'SKIPPED', reason: 'MAIL_OFF' });
  });

  it('clears the mark and retries when the mail server was never reached', async () => {
    const h = setup({
      sendError: Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }),
    });
    const counts = await processEvents([event('e1')], h.ports);
    expect(h.cleared).toEqual(['e1']);
    expect(counts.retried).toBe(1);
  });

  it('keeps the mark and fails as MAIL_UNKNOWN when delivery is unknown', async () => {
    const h = setup({ sendError: new Error('connection closed') });
    await processEvents([event('e1')], h.ports);
    expect(h.cleared).toEqual([]);
    expect(h.settled[0]?.s).toEqual({ kind: 'FAILED', error: MAIL_UNKNOWN });
  });

  it('fails a refused address without retry', async () => {
    const h = setup({
      sendError: Object.assign(new Error('no such user'), {
        permanent: true,
      }),
    });
    await processEvents([event('e1')], h.ports);
    expect(h.cleared).toEqual([]);
    expect(h.settled[0]?.s.kind).toBe('FAILED');
  });
});
