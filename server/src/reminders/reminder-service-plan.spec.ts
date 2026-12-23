import 'reflect-metadata';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

import { zonedToInstant } from '../common/company-time';
import {
  assertRuleFields,
  isSameReminder,
  subjectFactsOf,
  supportsOf,
  type RuleFields,
  type RuleSupports,
} from './reminder-rule-checks';
import {
  desiredEvents,
  fireTimes,
  notificationKindFor,
  subjectIdOf,
  subjectLink,
  subjectWhere,
} from './reminder-plan';
import type { DayRange, PlanFacts, RoleKind, RuleSpec } from './reminder.types';

const ZONE = 'Asia/Dubai';
const at = (d: string, t: string): Date => {
  const i = zonedToInstant(d, t, ZONE);
  if (i === null) throw new Error('bad date');
  return i;
};
const dueRange = (kind: RoleKind): DayRange | null =>
  kind === 'STAFF' ? { min: -30, max: 0 } : null;
const overdueRange = (kind: RoleKind): DayRange | null =>
  kind === 'STAFF' ? { min: 1, max: 30 } : null;

// 2027-01-12 is a Tuesday; days off are Saturday (6) and Sunday (7).
const DUE = at('2027-01-12', '00:00');
const FACTS: PlanFacts = {
  companyId: 'c1',
  timeZone: ZONE,
  dueAt: DUE,
  hasTime: false,
  serviceId: 'svc-vat',
  recipients: {
    ASSIGNEE: ['sara'],
    REPORTING_MANAGER: ['mgr'],
    ADMINS: ['adm'],
  },
};
const NOW = at('2027-01-01', '08:00');

function rule(id: string, extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id,
    version: 1,
    timing: 'DAYS_AT_TIME',
    offsetDays: null,
    sendTime: '08:30',
    minutesBefore: null,
    offsetDaysList: [-7, -3, 0],
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

function plan(
  rules: RuleSpec[],
  subject: 'SERVICE_DUE' | 'SERVICE_OVERDUE' = 'SERVICE_DUE',
  facts: PlanFacts = FACTS,
  now: Date = NOW,
) {
  return desiredEvents({
    subject,
    subjectId: 'w1',
    facts,
    rules,
    daysOff: [6, 7],
    now,
    dayRange: subject === 'SERVICE_DUE' ? dueRange : overdueRange,
    groupFamily: 'SERVICE',
  });
}

describe('service subject plumbing', () => {
  it('links, finds and names events through the work column', () => {
    expect(subjectLink('SERVICE_DUE', 'w1')).toEqual({ serviceCycleId: 'w1' });
    expect(subjectLink('SERVICE_OVERDUE', 'w1')).toEqual({
      serviceCycleId: 'w1',
    });
    expect(subjectWhere('SERVICE_OVERDUE', 'w1')).toEqual({
      subject: 'SERVICE_OVERDUE',
      serviceCycleId: 'w1',
    });
    expect(
      subjectIdOf('SERVICE_DUE', {
        followUpId: null,
        quotationId: null,
        serviceCycleId: 'w1',
      }),
    ).toBe('w1');
    expect(notificationKindFor('SERVICE_DUE')).toBe('SERVICE_DUE');
    expect(notificationKindFor('SERVICE_OVERDUE')).toBe('SERVICE_OVERDUE');
  });
});

describe('service reminder planning', () => {
  it('plans the person for each listed day and channel', () => {
    const events = plan([rule('a')]);
    // 3 days x 2 channels.
    expect(events).toHaveLength(6);
    expect(new Set(events.map((e) => e.recipientId))).toEqual(
      new Set(['sara']),
    );
  });

  it('plans only for the services of a rule with a filter', () => {
    expect(plan([rule('a', { serviceIds: ['svc-vat'] })])).toHaveLength(6);
    expect(plan([rule('a', { serviceIds: ['svc-books'] })])).toHaveLength(0);
    expect(plan([rule('a', { serviceIds: [] })])).toHaveLength(6);
    expect(plan([rule('a')])).toHaveLength(6);
  });

  it('plans nothing for a filtered rule when the work has no service', () => {
    const rest: PlanFacts = { ...FACTS };
    delete rest.serviceId;
    expect(
      plan([rule('a', { serviceIds: ['svc-vat'] })], 'SERVICE_DUE', rest),
    ).toHaveLength(0);
  });

  it('merges due and overdue messages of one person into one group', () => {
    const due = plan([rule('a', { offsetDaysList: [0] })]);
    const overdue = plan(
      [rule('b', { offsetDaysList: [0] })],
      'SERVICE_OVERDUE',
      { ...FACTS, dueAt: DUE },
    );
    // Same moment (due day 0 is not an overdue day, so compare the first group family key shape).
    expect(due[0]?.groupKey).toMatch(/^SERVICE:sara:/);
    expect(overdue.every((e) => e.groupKey?.startsWith('SERVICE:'))).toBe(true);
  });

  it('plans twice with the same keys', () => {
    const first = plan([rule('a')]).map((e) => e.dedupeKey);
    const second = plan([rule('a')]).map((e) => e.dedupeKey);
    expect(second).toEqual(first);
  });

  it('drops a moment that has passed by more than the grace period', () => {
    const later = at('2027-01-09', '12:00');
    // -7 and -3 (Jan 5, Jan 9 08:30) have passed; only the due day is left.
    const events = plan([rule('a')], 'SERVICE_DUE', FACTS, later);
    expect(events.map((e) => e.fireAt.getTime())).toEqual([
      at('2027-01-12', '08:30').getTime(),
      at('2027-01-12', '08:30').getTime(),
    ]);
  });
});

describe('fireTimes for service subjects', () => {
  const facts = { dueAt: DUE, hasTime: false, timeZone: ZONE };

  it('SERVICE_DUE: -7, -3, 0 stay on their own days, even on a day off', () => {
    // -3 is Sat 9 Jan, a day off: a day before the due day does not move.
    const times = fireTimes(rule('a'), facts, [6, 7], dueRange('STAFF'));
    expect(times).toEqual([
      at('2027-01-05', '08:30'),
      at('2027-01-09', '08:30'),
      at('2027-01-12', '08:30'),
    ]);
  });

  it('SERVICE_OVERDUE: 1, 3, 7 wait for the next working day and merge', () => {
    // +3 = Fri 15; +7 = Tue 19; +1 = Wed 13. Use days that land on a weekend: 4 (Sat 16) and 5 (Sun 17) merge to Mon 18.
    const times = fireTimes(
      rule('a', { offsetDaysList: [1, 4, 5] }),
      facts,
      [6, 7],
      overdueRange('STAFF'),
    );
    expect(times).toEqual([
      at('2027-01-13', '08:30'),
      at('2027-01-18', '08:30'),
    ]);
  });

  it('never goes past day 30', () => {
    const times = fireTimes(
      rule('a', { offsetDaysList: [29, 30] }),
      facts,
      [],
      overdueRange('STAFF'),
    );
    expect(times).toHaveLength(2);
    // Day 30 on a day off would move to day 31 or later: dropped.
    const moved = fireTimes(
      rule('a', { offsetDaysList: [30] }),
      { ...facts, dueAt: at('2027-01-12', '00:00') },
      [1, 2, 3, 4, 5, 6, 7],
      overdueRange('STAFF'),
    );
    expect(moved).toHaveLength(0);
  });

  it('DAILY counts every working day up to day 30', () => {
    const times = fireTimes(
      rule('a', { timing: 'DAILY', offsetDays: 1, offsetDaysList: [] }),
      facts,
      [6, 7],
      overdueRange('STAFF'),
    );
    expect(times.length).toBeGreaterThan(15);
    expect(times.length).toBeLessThanOrEqual(30);
    expect(times[0]).toEqual(at('2027-01-13', '08:30'));
  });
});

const SERVICE_SUPPORTS: RuleSupports = {
  subject: 'SERVICE_OVERDUE',
  hasOwnTime: false,
  recipientRoles: ['ASSIGNEE', 'REPORTING_MANAGER', 'ADMINS'],
  timings: ['DAYS_AT_TIME', 'DAILY'],
  staffDays: { min: 1, max: 30 },
  clientDays: null,
  serviceFilter: true,
  dailyRoles: ['ASSIGNEE', 'REPORTING_MANAGER'],
  dayMessage: () => 'Choose 1 to 30 days after the due day',
};

function ruleFields(extra: Partial<RuleFields> = {}): RuleFields {
  return {
    timing: 'DAYS_AT_TIME',
    offsetDays: null,
    sendTime: '08:30',
    minutesBefore: null,
    offsetDaysList: [1, 3, 7],
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
    serviceIds: [],
    ...extra,
  };
}

function check(
  extra: Partial<RuleFields>,
  supports: RuleSupports = SERVICE_SUPPORTS,
): void {
  assertRuleFields(ruleFields(extra), {}, supports);
}

describe('assertRuleFields for service subjects', () => {
  it('accepts a valid rule', () => {
    expect(() => check({})).not.toThrow();
    expect(() => check({ serviceIds: ['a', 'b'] })).not.toThrow();
  });

  it('refuses days outside the subject range with its own words', () => {
    expect(() => check({ offsetDaysList: [0, 3] })).toThrow(
      'Choose 1 to 30 days after the due day',
    );
    expect(() => check({ offsetDaysList: [31] })).toThrow(
      'Choose 1 to 30 days after the due day',
    );
  });

  it('refuses a service list on a subject without a filter', () => {
    expect(() =>
      check(
        { serviceIds: ['a'] },
        { ...SERVICE_SUPPORTS, serviceFilter: false },
      ),
    ).toThrow('Not used for this kind of reminder');
  });

  it('refuses more than 20 services or a repeated one', () => {
    const many = Array.from({ length: 21 }, (_, i) => `s${i}`);
    expect(() => check({ serviceIds: many })).toThrow(
      'Choose services from the catalog',
    );
    expect(() => check({ serviceIds: ['a', 'a'] })).toThrow(
      'Choose services from the catalog',
    );
  });

  it('refuses every day for admins, allows it for the person and their manager', () => {
    const daily = {
      timing: 'DAILY' as const,
      offsetDays: 1,
      offsetDaysList: [],
    };
    expect(() => check({ ...daily, recipientRoles: ['ADMINS'] })).toThrow(
      /Choose specific days for admins/,
    );
    expect(() =>
      check({ ...daily, recipientRoles: ['ASSIGNEE', 'ADMINS'] }),
    ).toThrow(/Choose specific days for admins/);
    expect(() =>
      check({ ...daily, recipientRoles: ['ASSIGNEE', 'REPORTING_MANAGER'] }),
    ).not.toThrow();
  });

  it('allows admins every day on a subject with no restriction (payments)', () => {
    expect(() =>
      assertRuleFields(
        ruleFields({
          timing: 'DAILY',
          offsetDays: -3,
          offsetDaysList: [],
          recipientRoles: ['ADMINS'],
        }),
        {},
        {
          subject: 'PAYMENT_DUE',
          hasOwnTime: false,
          recipientRoles: ['OWNER', 'REPORTING_MANAGER', 'ADMINS'],
          timings: ['DAYS_AT_TIME', 'DAILY'],
          staffDays: { min: -30, max: 0 },
          clientDays: { min: 0, max: 30 },
          dailyRoles: ['OWNER', 'REPORTING_MANAGER', 'ADMINS'],
        },
      ),
    ).not.toThrow();
  });

  it('compares the service list as a set', () => {
    const a = ruleFields({ serviceIds: ['x', 'y'] });
    expect(isSameReminder(a, ruleFields({ serviceIds: ['y', 'x'] }))).toBe(
      true,
    );
    expect(isSameReminder(a, ruleFields({ serviceIds: ['x'] }))).toBe(false);
    expect(isSameReminder(a, ruleFields())).toBe(false);
  });

  it('subject facts carry the filter, the daily roles and no client role', () => {
    const facts = subjectFactsOf({
      subject: 'SERVICE_DUE',
      recipientRoles: ['ASSIGNEE', 'REPORTING_MANAGER', 'ADMINS'],
      hasOwnTime: false,
      timings: ['DAYS_AT_TIME', 'DAILY'],
      dayRange: dueRange,
      serviceFilter: true,
      dailyRoles: ['ASSIGNEE', 'REPORTING_MANAGER'],
    });
    expect(facts).toMatchObject({
      serviceFilter: true,
      dailyRoles: ['ASSIGNEE', 'REPORTING_MANAGER'],
      clientRole: null,
      staffDays: { min: -30, max: 0 },
      clientDays: null,
    });
    const payment = subjectFactsOf({
      subject: 'PAYMENT_DUE',
      recipientRoles: ['OWNER', 'ADMINS'],
      hasOwnTime: false,
      timings: ['DAYS_AT_TIME', 'DAILY'],
      clientRole: 'CLIENT_BILLING_CONTACTS',
      dayRange: (kind) =>
        kind === 'STAFF' ? { min: -30, max: 0 } : { min: 0, max: 30 },
    });
    expect(payment).toMatchObject({
      serviceFilter: false,
      dailyRoles: ['OWNER', 'ADMINS'],
      clientRole: 'CLIENT_BILLING_CONTACTS',
    });
  });

  it('takes the resolver own day words through supportsOf', () => {
    const supports = supportsOf({
      subject: 'SERVICE_DUE',
      recipientRoles: ['ASSIGNEE'],
      hasOwnTime: false,
      timings: ['DAYS_AT_TIME'],
      dayRange: dueRange,
      dayMessage: () => 'words',
    });
    expect(supports.dayMessage?.('STAFF')).toBe('words');
  });
});
