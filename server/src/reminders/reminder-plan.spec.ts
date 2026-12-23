import { zonedToInstant } from '../common/company-time';
import {
  REMINDER_PLAN_GRACE_MS,
  REMINDER_RETRY_MAX_MS,
} from '../common/constants';
import {
  afterFailure,
  dedupeKeyOf,
  desiredEvents,
  diffEvents,
  fireTime,
  groupKeyOf,
  retryDelayMs,
  type DesiredEvent,
  type StoredEvent,
} from './reminder-plan';
import type { PlanFacts, RuleSpec } from './reminder.types';

const DUBAI = 'Asia/Dubai';
const NEW_YORK = 'America/New_York';
const WEEKEND = [6, 7];
const FOLLOW_UP = 'f0000000-0000-4000-8000-000000000001';
const ASSIGNEE = 'a0000000-0000-4000-8000-000000000001';
const MANAGER = 'a0000000-0000-4000-8000-000000000002';

function at(date: string, time: string, zone = DUBAI): Date {
  const instant = zonedToInstant(date, time, zone);
  if (instant === null) throw new Error('bad test date');
  return instant;
}

function dayRule(offsetDays: number, extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id: `r-day-${offsetDays}`,
    version: 1,
    timing: 'DAY_AT_TIME',
    offsetDays,
    sendTime: '08:30',
    minutesBefore: null,
    offsetDaysList: [],
    channels: ['IN_APP'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

function beforeRule(minutes: number, extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id: `r-before-${minutes}`,
    version: 1,
    timing: 'BEFORE_TIME',
    offsetDays: null,
    sendTime: null,
    minutesBefore: minutes,
    offsetDaysList: [],
    channels: ['IN_APP'],
    recipientRoles: ['ASSIGNEE'],
    grouped: false,
    isActive: true,
    ...extra,
  };
}

function facts(extra: Partial<PlanFacts> = {}): PlanFacts {
  return {
    companyId: 'c1',
    timeZone: DUBAI,
    dueAt: at('2026-12-22', '14:30'),
    hasTime: true,
    recipients: { ASSIGNEE: [ASSIGNEE] },
    ...extra,
  };
}

const allDay = (date: string, zone = DUBAI): Partial<PlanFacts> => ({
  dueAt: at(date, '23:59', zone),
  hasTime: false,
  timeZone: zone,
});

describe('fireTime', () => {
  it('sends on the due day at the set time, in company time', () => {
    const when = fireTime(dayRule(0), facts(), WEEKEND);
    expect(when).toEqual(at('2026-12-22', '08:30'));
    expect(when?.toISOString()).toBe('2026-12-22T04:30:00.000Z');
  });

  it('uses the date of an all-day follow-up, stored at 23:59', () => {
    expect(fireTime(dayRule(0), facts(allDay('2026-12-22')), WEEKEND)).toEqual(
      at('2026-12-22', '08:30'),
    );
  });

  it.each([-3, -2, -1, 0])(
    'moves a day before by %i days without skipping days off',
    (offset) => {
      // Due Monday 2026-12-21: three days before is Friday, the days off are not skipped for "before".
      const result = fireTime(
        dayRule(offset),
        facts(allDay('2026-12-21')),
        WEEKEND,
      );
      const days = ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'];
      expect(result).toEqual(at(days[offset + 3] ?? '', '08:30'));
    },
  );

  it.each([1, 2, 3, 5, 7])('adds %i days after a working day', (offset) => {
    // Due Monday 2026-12-14: +1 Tue, +2 Wed, +3 Thu, +5 Sat -> Mon 21, +7 Mon 21.
    const expected: Record<number, string> = {
      1: '2026-12-15',
      2: '2026-12-16',
      3: '2026-12-17',
      5: '2026-12-21',
      7: '2026-12-21',
    };
    expect(
      fireTime(dayRule(offset), facts(allDay('2026-12-14')), WEEKEND),
    ).toEqual(at(expected[offset] ?? '', '08:30'));
  });

  it('moves an overdue reminder from a day off to the next working day', () => {
    // Due Friday 2026-12-18, one day after is Saturday: waits for Monday.
    expect(fireTime(dayRule(1), facts(allDay('2026-12-18')), WEEKEND)).toEqual(
      at('2026-12-21', '08:30'),
    );
  });

  it('never moves the due day or the days before it', () => {
    // Due on a Saturday: sent on the Saturday, someone chose that date.
    expect(fireTime(dayRule(0), facts(allDay('2026-12-19')), WEEKEND)).toEqual(
      at('2026-12-19', '08:30'),
    );
    expect(fireTime(dayRule(-1), facts(allDay('2026-12-20')), WEEKEND)).toEqual(
      at('2026-12-19', '08:30'),
    );
  });

  it('works when the company has no days off', () => {
    expect(fireTime(dayRule(1), facts(allDay('2026-12-18')), [])).toEqual(
      at('2026-12-19', '08:30'),
    );
  });

  it('keeps 08:30 on the wall clock across a daylight saving change', () => {
    const due = allDay('2026-03-09', NEW_YORK);
    const before = fireTime(dayRule(-2), facts(due), []);
    const after = fireTime(dayRule(-1), facts(due), []);
    // 2026-03-07 is winter time (UTC-5); 2026-03-08 is summer time (UTC-4).
    expect(before?.toISOString()).toBe('2026-03-07T13:30:00.000Z');
    expect(after?.toISOString()).toBe('2026-03-08T12:30:00.000Z');
  });

  it('fires a set number of minutes before a timed follow-up', () => {
    expect(fireTime(beforeRule(15), facts(), WEEKEND)).toEqual(
      at('2026-12-22', '14:15'),
    );
    expect(fireTime(beforeRule(120), facts(), WEEKEND)).toEqual(
      at('2026-12-22', '12:30'),
    );
  });

  it('gives nothing before the time of an all-day follow-up', () => {
    expect(
      fireTime(beforeRule(15), facts(allDay('2026-12-22')), WEEKEND),
    ).toBeNull();
  });

  it('gives nothing for a rule with missing fields', () => {
    expect(
      fireTime(dayRule(0, { sendTime: null }), facts(), WEEKEND),
    ).toBeNull();
    expect(
      fireTime(beforeRule(15, { minutesBefore: null }), facts(), WEEKEND),
    ).toBeNull();
  });
});

describe('keys', () => {
  const base = {
    subject: 'FOLLOW_UP_DUE' as const,
    subjectId: FOLLOW_UP,
    ruleId: 'r1',
    ruleVersion: 3,
    recipientId: ASSIGNEE,
    channel: 'EMAIL' as const,
    fireAt: new Date('2026-12-22T04:30:00.000Z'),
  };

  it('are stable for the same input and name the rule version', () => {
    expect(dedupeKeyOf(base)).toBe(dedupeKeyOf({ ...base }));
    expect(dedupeKeyOf(base)).toBe(
      `FOLLOW_UP_DUE:${FOLLOW_UP}:r1:v3:${ASSIGNEE}:EMAIL:2026-12-22T04:30:00.000Z`,
    );
    expect(dedupeKeyOf({ ...base, ruleVersion: 4 })).not.toBe(
      dedupeKeyOf(base),
    );
  });

  it('group by person, channel and moment, not by rule or subject', () => {
    const key = groupKeyOf({
      subject: 'FOLLOW_UP_DUE',
      recipientId: ASSIGNEE,
      channel: 'EMAIL',
      fireAt: base.fireAt,
    });
    expect(key).toBe(
      `FOLLOW_UP_DUE:${ASSIGNEE}:EMAIL:2026-12-22T04:30:00.000Z`,
    );
  });
});

describe('desiredEvents', () => {
  const now = at('2026-12-22', '07:00');

  function desire(
    rules: RuleSpec[],
    extra: Partial<PlanFacts> | null = {},
    at_: Date = now,
  ): DesiredEvent[] {
    return desiredEvents({
      subject: 'FOLLOW_UP_DUE',
      subjectId: FOLLOW_UP,
      facts: extra === null ? null : facts(extra),
      rules,
      daysOff: WEEKEND,
      now: at_,
    });
  }

  it('gives one event per rule, person and channel', () => {
    const events = desire([
      dayRule(0, { channels: ['IN_APP', 'EMAIL'] }),
      beforeRule(15),
    ]);
    expect(events).toHaveLength(3);
    expect(new Set(events.map((e) => e.dedupeKey)).size).toBe(3);
  });

  it('groups only the rules that are grouped, and rules 1 and 3 share a group', () => {
    // Follow-up A is due today (rule offset 0); follow-up B was due yesterday (offset 1).
    const today = desire([dayRule(0)]);
    const yesterday = desiredEvents({
      subject: 'FOLLOW_UP_DUE',
      subjectId: 'f0000000-0000-4000-8000-000000000002',
      facts: facts(allDay('2026-12-21')),
      rules: [dayRule(1)],
      daysOff: WEEKEND,
      now,
    });
    expect(today[0]?.groupKey).not.toBeNull();
    expect(today[0]?.groupKey).toBe(yesterday[0]?.groupKey);
    expect(desire([beforeRule(15)])[0]?.groupKey).toBeNull();
  });

  it('skips a rule that is off', () => {
    expect(desire([dayRule(0, { isActive: false })])).toEqual([]);
  });

  it('gives each distinct person once, even for two roles', () => {
    const same = desire(
      [dayRule(0, { recipientRoles: ['ASSIGNEE', 'REPORTING_MANAGER'] })],
      {
        recipients: {
          ASSIGNEE: [ASSIGNEE],
          REPORTING_MANAGER: [ASSIGNEE],
        },
      },
    );
    expect(same).toHaveLength(1);
    const two = desire(
      [dayRule(0, { recipientRoles: ['ASSIGNEE', 'REPORTING_MANAGER'] })],
      {
        recipients: {
          ASSIGNEE: [ASSIGNEE],
          REPORTING_MANAGER: [MANAGER],
        },
      },
    );
    expect(two.map((e) => e.recipientId).sort()).toEqual(
      [ASSIGNEE, MANAGER].sort(),
    );
  });

  it('gives nothing for a role with no person', () => {
    expect(
      desire([dayRule(0, { recipientRoles: ['REPORTING_MANAGER'] })]),
    ).toEqual([]);
  });

  it('does not plan a moment that has already passed, but keeps the grace period', () => {
    const fire = at('2026-12-22', '08:30');
    expect(
      desire([dayRule(0)], {}, new Date(fire.getTime() + 60_000)),
    ).toHaveLength(1);
    expect(
      desire(
        [dayRule(0)],
        {},
        new Date(fire.getTime() + REMINDER_PLAN_GRACE_MS + 1),
      ),
    ).toHaveLength(0);
  });

  it('gives a follow-up added at 10:00 for today no morning message but the next ones', () => {
    const late = at('2026-12-22', '10:00');
    const events = desire([dayRule(0), beforeRule(15), dayRule(1)], {}, late);
    expect(events.map((e) => e.ruleId).sort()).toEqual([
      'r-before-15',
      'r-day-1',
    ]);
  });

  it('gives a closed or missing subject no events', () => {
    expect(desire([dayRule(0), beforeRule(15)], null)).toEqual([]);
  });
});

describe('diffEvents', () => {
  const rules = [dayRule(0, { channels: ['IN_APP', 'EMAIL'] }), beforeRule(15)];
  const now = at('2026-12-22', '07:00');
  const desired = desiredEvents({
    subject: 'FOLLOW_UP_DUE',
    subjectId: FOLLOW_UP,
    facts: facts(),
    rules,
    daysOff: WEEKEND,
    now,
  });

  function stored(
    events: DesiredEvent[],
    extra: Partial<StoredEvent> = {},
  ): StoredEvent[] {
    return events.map((event, i) => ({
      id: `e${i}`,
      dedupeKey: event.dedupeKey,
      status: 'PENDING',
      attempts: 0,
      ...extra,
    }));
  }

  it('planning twice inserts and deletes nothing', () => {
    const first = diffEvents([], desired);
    expect(first.insert).toHaveLength(desired.length);
    const second = diffEvents(stored(desired), desired);
    expect(second).toEqual({ deleteIds: [], insert: [] });
  });

  it('never inserts a key that exists in any status, so a sent reminder never goes twice', () => {
    for (const status of ['SENT', 'SKIPPED', 'FAILED', 'PENDING'] as const) {
      expect(diffEvents(stored(desired, { status }), desired).insert).toEqual(
        [],
      );
    }
  });

  it('a rule edit removes only pending untaken events and inserts the new ones', () => {
    const old = stored(desired);
    const [sent, pending, taken, skipped, failed] = [
      { ...old[0], status: 'SENT' as const },
      { ...old[1], status: 'PENDING' as const },
      { ...old[2], status: 'PENDING' as const, attempts: 1 },
      {
        id: 'skip',
        dedupeKey: 'k-skipped',
        status: 'SKIPPED' as const,
        attempts: 1,
      },
      {
        id: 'fail',
        dedupeKey: 'k-failed',
        status: 'FAILED' as const,
        attempts: 5,
      },
    ] as StoredEvent[];
    const edited = desiredEvents({
      subject: 'FOLLOW_UP_DUE',
      subjectId: FOLLOW_UP,
      facts: facts(),
      rules: rules.map((rule) => ({ ...rule, version: 2 })),
      daysOff: WEEKEND,
      now,
    });
    const diff = diffEvents([sent, pending, taken, skipped, failed], edited);
    expect(diff.deleteIds).toEqual([pending?.id]);
    expect(diff.deleteIds).not.toContain(sent?.id);
    expect(diff.deleteIds).not.toContain(taken?.id);
    expect(diff.deleteIds).not.toContain('skip');
    expect(diff.deleteIds).not.toContain('fail');
    expect(diff.insert).toHaveLength(edited.length);
  });

  it('swaps the pending events of a moved follow-up', () => {
    const before = stored(desired);
    const moved = desiredEvents({
      subject: 'FOLLOW_UP_DUE',
      subjectId: FOLLOW_UP,
      facts: facts({ dueAt: at('2026-12-23', '14:30') }),
      rules,
      daysOff: WEEKEND,
      now,
    });
    const diff = diffEvents(before, moved);
    expect(diff.deleteIds).toHaveLength(before.length);
    expect(diff.insert).toHaveLength(moved.length);
  });

  it('swaps the person of a reassigned follow-up', () => {
    const before = stored(desired);
    const given = desiredEvents({
      subject: 'FOLLOW_UP_DUE',
      subjectId: FOLLOW_UP,
      facts: facts({ recipients: { ASSIGNEE: [MANAGER] } }),
      rules,
      daysOff: WEEKEND,
      now,
    });
    const diff = diffEvents(before, given);
    expect(diff.deleteIds).toHaveLength(before.length);
    expect(diff.insert.every((event) => event.recipientId === MANAGER)).toBe(
      true,
    );
  });

  it('removes every pending event of a closed follow-up', () => {
    const closed = desiredEvents({
      subject: 'FOLLOW_UP_DUE',
      subjectId: FOLLOW_UP,
      facts: null,
      rules,
      daysOff: WEEKEND,
      now,
    });
    const diff = diffEvents(stored(desired), closed);
    expect(diff.insert).toEqual([]);
    expect(diff.deleteIds).toHaveLength(desired.length);
  });
});

describe('retries', () => {
  const now = new Date('2026-12-22T05:00:00.000Z');

  it('backs off one minute, doubling, at most an hour', () => {
    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([
      60_000, 120_000, 240_000, 480_000,
    ]);
    expect(retryDelayMs(30)).toBe(REMINDER_RETRY_MAX_MS);
    expect(retryDelayMs(0)).toBe(60_000);
  });

  it('keeps trying until the fifth attempt, then fails', () => {
    expect(afterFailure(1, now)).toEqual({
      status: 'PENDING',
      nextAttemptAt: new Date(now.getTime() + 60_000),
    });
    expect(afterFailure(4, now).status).toBe('PENDING');
    expect(afterFailure(5, now)).toEqual({ status: 'FAILED' });
  });
});
