import { zonedToInstant } from '../common/company-time';
import { reasonInfo, endStatusOf } from '../proformas/auto-proforma-rules';
import { desiredEvents, diffEvents } from './reminder-plan';
import type { DayRange, PlanFacts, RuleSpec, RoleKind } from './reminder.types';

const ZONE = 'Asia/Dubai';
const at = (d: string, t: string): Date => {
  const i = zonedToInstant(d, t, ZONE);
  if (i === null) throw new Error('bad date');
  return i;
};
const range = (kind: RoleKind): DayRange =>
  kind === 'STAFF' ? { min: -30, max: 0 } : { min: 0, max: 30 };

function rule(id: string, extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id,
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
    ...extra,
  };
}

const FACTS: PlanFacts = {
  companyId: 'c1',
  timeZone: ZONE,
  dueAt: at('2027-01-12', '00:00'),
  hasTime: false,
  recipients: { CLIENT_BILLING_CONTACTS: ['ct1'], OWNER: ['owner'] },
};
const NOW = at('2027-01-05', '08:00');

function plan(rules: RuleSpec[], subject: 'PAYMENT_DUE' | 'PAYMENT_OVERDUE') {
  return desiredEvents({
    subject,
    subjectId: 'cy1',
    facts: FACTS,
    rules,
    daysOff: [6, 7],
    now: NOW,
    dayRange: range,
    groupFamily: 'PAYMENT',
  });
}

describe('payment reminder planning', () => {
  it('addresses client events to the contact, with c: holders', () => {
    const events = plan([rule('a')], 'PAYMENT_DUE');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ recipientId: null, contactId: 'ct1' });
    expect(events[0]?.dedupeKey).toContain('c:ct1');
  });

  it('puts due and overdue rules that fire together into one group', () => {
    const due = plan([rule('a')], 'PAYMENT_DUE');
    const overdue = plan(
      [rule('b', { offsetDaysList: [0] })],
      'PAYMENT_OVERDUE',
    );
    expect(due[0]?.groupKey).not.toBeNull();
    expect(due[0]?.groupKey).toBe(overdue[0]?.groupKey);
  });

  it('plans twice and inserts nothing the second time', () => {
    const first = plan([rule('a')], 'PAYMENT_DUE');
    const stored = first.map((e, i) => ({
      id: `e${i}`,
      dedupeKey: e.dedupeKey,
      status: 'PENDING' as const,
      attempts: 0,
    }));
    const diff = diffEvents(stored, plan([rule('a')], 'PAYMENT_DUE'));
    expect(diff.insert).toEqual([]);
    expect(diff.deleteIds).toEqual([]);
  });

  it('deletes untaken events when the period is paid', () => {
    const stored = plan([rule('a')], 'PAYMENT_DUE').map((e, i) => ({
      id: `e${i}`,
      dedupeKey: e.dedupeKey,
      status: 'PENDING' as const,
      attempts: 0,
    }));
    const diff = diffEvents(stored, []);
    expect(diff.deleteIds).toEqual(['e0']);
  });
});

describe('automatic period proforma outcomes', () => {
  it('bells an amount that differs and needs attention', () => {
    expect(reasonInfo('AMOUNT_DIFFERS', { hasDraft: false }).bell).toBe(true);
    expect(endStatusOf('AMOUNT_DIFFERS')).toBe('NEEDS_ATTENTION');
  });

  it('ends quietly when staff made it or the deal closed', () => {
    for (const reason of ['STAFF', 'DEAL_CLOSED'] as const) {
      expect(reasonInfo(reason, { hasDraft: false }).bell).toBe(false);
      expect(endStatusOf(reason)).toBe('DONE');
    }
  });
});
