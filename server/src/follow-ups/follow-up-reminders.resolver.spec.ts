import { zonedToInstant } from '../common/company-time';
import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { ReminderRegistry } from '../reminders/reminder.registry';
import type {
  CheckedItem,
  EventRef,
  RuleSpec,
} from '../reminders/reminder.types';
import type { SettingsService } from '../settings/settings.service';
import type { Recipient } from '../users/users.types';
import { FollowUpReminderResolver } from './follow-up-reminders.resolver';
import { renderFollowUpMessage } from './follow-up-reminder-text';

const COMPANY = 'company-1';
const ZONE = 'Asia/Dubai';
const ME = 'user-me';
const BOSS = 'user-boss';
const OTHER = 'user-other';
const FOLLOW_UP = 'follow-up-1';

function at(date: string, time: string): Date {
  const instant = zonedToInstant(date, time, ZONE);
  if (instant === null) throw new Error('bad date');
  return instant;
}

function entry(flags: Partial<PermissionEntry> = {}): PermissionEntry {
  return {
    view: false,
    create: false,
    edit: false,
    delete: false,
    import: false,
    export: false,
    assign: false,
    send: false,
    configure: false,
    scope: 'COMPANY',
    ...flags,
  };
}

function person(
  id: string,
  grants: Partial<Record<PermissionModule, Partial<PermissionEntry>>>,
  teamScopeUserIds: string[] = [id],
): Recipient {
  const permissions = Object.fromEntries(
    Object.values(PermissionModule).map((module) => [
      module,
      entry(grants[module]),
    ]),
  ) as AuthUser['permissions'];
  return {
    id,
    companyId: COMPANY,
    name: id,
    email: `${id}@example.test`,
    emailSignature: null,
    isActive: true,
    timeZone: ZONE,
    access: {
      id,
      companyId: COMPANY,
      permissions,
      teamScopeUserIds,
      companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
    },
  };
}

const STAFF = person(ME, {
  TASKS: { view: true, scope: 'OWN' },
  LEADS: { view: true, scope: 'OWN' },
});

function rule(extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id: 'rule-1',
    version: 1,
    timing: 'DAY_AT_TIME',
    offsetDays: 0,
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

type Row = Record<string, unknown>;

function row(extra: Row = {}): Row {
  return {
    id: FOLLOW_UP,
    companyId: COMPANY,
    type: 'CALL',
    title: null,
    dueAt: at('2026-12-22', '23:59'),
    allDay: true,
    status: 'OPEN',
    assigneeId: ME,
    leadId: 'lead-1',
    accountId: null,
    contactId: null,
    dealId: null,
    assignee: { name: 'Sara', reportingManagerId: BOSS },
    company: { timezone: ZONE },
    lead: { name: 'Ahmed Khan', ownerId: ME, archivedAt: null },
    account: null,
    contact: null,
    deal: null,
    ...extra,
  };
}

function resolverFor(stored: Row | null): FollowUpReminderResolver {
  const prisma = {
    followUp: { findFirst: () => Promise.resolve(stored) },
  } as unknown as PrismaService;
  const settings = {
    followUpPlan: () => Promise.resolve({ daysOff: [6, 7] }),
  } as unknown as SettingsService;
  return new FollowUpReminderResolver(prisma, settings, new ReminderRegistry());
}

function ref(
  ruleSpec: RuleSpec,
  fireAt: Date,
  recipientId = ME,
  channel: EventRef['channel'] = 'IN_APP',
): EventRef {
  return {
    id: 'event-1',
    companyId: COMPANY,
    subject: 'FOLLOW_UP_DUE',
    subjectId: FOLLOW_UP,
    rule: ruleSpec,
    recipientId,
    channel,
    fireAt,
  };
}

const MORNING = at('2026-12-22', '08:30');
const NOW = at('2026-12-22', '08:31');

describe('FollowUpReminderResolver.check', () => {
  it('passes an open follow-up on its day and words it for the person', async () => {
    const result = await resolverFor(row({ title: 'Send the quote' })).check(
      ref(rule(), MORNING),
      STAFF,
      NOW,
    );
    expect(result).toMatchObject({
      ok: true,
      item: {
        role: 'ASSIGNEE',
        line: 'Call: Send the quote · Lead Ahmed Khan',
        link: '/leads/lead-1',
      },
    });
  });

  it.each(['DONE', 'CANCELLED', 'WAITING'])(
    'skips a %s follow-up as SUBJECT_CLOSED',
    async (status) => {
      const result = await resolverFor(row({ status })).check(
        ref(rule(), MORNING),
        STAFF,
        NOW,
      );
      expect(result).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
    },
  );

  it('skips a deleted follow-up as SUBJECT_CLOSED', async () => {
    const result = await resolverFor(null).check(
      ref(rule(), MORNING),
      STAFF,
      NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
  });

  it('skips a follow-up that moved as STALE', async () => {
    const moved = row({ dueAt: at('2026-12-23', '23:59') });
    const result = await resolverFor(moved).check(
      ref(rule(), MORNING),
      STAFF,
      NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'STALE' });
  });

  it('skips a follow-up whose time changed as STALE for a reminder before it', async () => {
    const before = rule({
      timing: 'BEFORE_TIME',
      offsetDays: null,
      sendTime: null,
      minutesBefore: 15,
      grouped: false,
    });
    const stored = row({ allDay: false, dueAt: at('2026-12-22', '15:00') });
    const planned = at('2026-12-22', '14:15');
    expect(
      await resolverFor(stored).check(
        ref(before, planned),
        STAFF,
        at('2026-12-22', '14:16'),
      ),
    ).toEqual({ ok: false, reason: 'STALE' });
    const same = row({ allDay: false, dueAt: at('2026-12-22', '14:30') });
    expect(
      await resolverFor(same).check(
        ref(before, planned),
        STAFF,
        at('2026-12-22', '14:16'),
      ),
    ).toMatchObject({ ok: true });
  });

  it('skips a reminder to someone the follow-up was given away from as STALE', async () => {
    const given = row({ assigneeId: OTHER });
    const result = await resolverFor(given).check(
      ref(rule(), MORNING),
      STAFF,
      NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'STALE' });
  });

  it('skips the old manager when the reporting manager changed', async () => {
    const manager = rule({
      recipientRoles: ['REPORTING_MANAGER'],
      offsetDays: 2,
    });
    const changed = row({
      assignee: { name: 'Sara', reportingManagerId: OTHER },
    });
    const fire = at('2026-12-24', '08:30');
    const boss = person(BOSS, { TASKS: { view: true, scope: 'TEAM' } }, [
      BOSS,
      ME,
    ]);
    const result = await resolverFor(changed).check(
      ref(manager, fire, BOSS),
      boss,
      at('2026-12-24', '08:31'),
    );
    expect(result).toEqual({ ok: false, reason: 'STALE' });
  });

  it('skips while the record is archived', async () => {
    const archived = row({
      lead: { name: 'Ahmed Khan', ownerId: ME, archivedAt: new Date() },
    });
    const result = await resolverFor(archived).check(
      ref(rule(), MORNING),
      STAFF,
      NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'RECORD_ARCHIVED' });
  });

  it('skips a person without Follow-ups view as NO_ACCESS', async () => {
    const noTasks = person(ME, { LEADS: { view: true, scope: 'OWN' } });
    const result = await resolverFor(row()).check(
      ref(rule(), MORNING),
      noTasks,
      NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'NO_ACCESS' });
  });

  it('skips a manager whose scope does not reach the person as NO_ACCESS', async () => {
    const manager = rule({
      recipientRoles: ['REPORTING_MANAGER'],
      offsetDays: 2,
    });
    const boss = person(BOSS, { TASKS: { view: true, scope: 'OWN' } });
    const result = await resolverFor(row()).check(
      ref(manager, at('2026-12-24', '08:30'), BOSS),
      boss,
      at('2026-12-24', '08:31'),
    );
    expect(result).toEqual({ ok: false, reason: 'NO_ACCESS' });
  });

  it('names a hidden record "a record hidden from you" and links nowhere but the list', async () => {
    const noLeads = person(ME, { TASKS: { view: true, scope: 'OWN' } });
    const result = await resolverFor(row()).check(
      ref(rule(), MORNING),
      noLeads,
      NOW,
    );
    expect(result).toMatchObject({
      ok: true,
      item: { line: 'Call · a record hidden from you', link: null },
    });
    if (result.ok) {
      expect(result.item.line).not.toContain('Ahmed');
      expect(renderFollowUpMessage([result.item], 'IN_APP').link).toBe(
        '/follow-ups',
      );
    }
  });

  it('is LATE after a day-at-time moment has gone by, and before-time after the due time', async () => {
    const nextDay = at('2026-12-23', '08:31');
    expect(
      await resolverFor(row()).check(ref(rule(), MORNING), STAFF, nextDay),
    ).toEqual({ ok: false, reason: 'LATE' });

    const before = rule({
      timing: 'BEFORE_TIME',
      offsetDays: null,
      sendTime: null,
      minutesBefore: 15,
      grouped: false,
    });
    const stored = row({ allDay: false, dueAt: at('2026-12-22', '14:30') });
    const planned = at('2026-12-22', '14:15');
    expect(
      await resolverFor(stored).check(
        ref(before, planned),
        STAFF,
        at('2026-12-22', '14:30'),
      ),
    ).toEqual({ ok: false, reason: 'LATE' });
    expect(
      await resolverFor(stored).check(
        ref(before, planned),
        STAFF,
        at('2026-12-22', '14:20'),
      ),
    ).toMatchObject({ ok: true });
  });

  it('puts the assignee first for a manager and says when it is for a time', async () => {
    const manager = rule({
      recipientRoles: ['REPORTING_MANAGER'],
      offsetDays: 2,
    });
    const stored = row({ allDay: false, dueAt: at('2026-12-22', '14:30') });
    const boss = person(
      BOSS,
      {
        TASKS: { view: true, scope: 'TEAM' },
        LEADS: { view: true, scope: 'COMPANY' },
      },
      [BOSS, ME],
    );
    const result = await resolverFor(stored).check(
      ref(manager, at('2026-12-24', '08:30'), BOSS),
      boss,
      at('2026-12-24', '08:31'),
    );
    expect(result).toMatchObject({
      ok: true,
      item: {
        role: 'REPORTING_MANAGER',
        line: 'Sara: Call · Lead Ahmed Khan · 2:30 PM',
      },
    });
  });
});

function checked(extra: Partial<CheckedItem> = {}): CheckedItem {
  return {
    eventId: 'e',
    role: 'ASSIGNEE',
    timing: 'DAY_AT_TIME',
    offsetDays: 0,
    grouped: true,
    sortKey: 0,
    label: 'Call',
    time: null,
    line: 'Call · Lead A',
    assignee: { id: ME, name: 'Sara' },
    link: '/leads/1',
    ...extra,
  };
}

describe('renderFollowUpMessage', () => {
  const many = (n: number, extra: Partial<CheckedItem> = {}): CheckedItem[] =>
    Array.from({ length: n }, (_, i) =>
      checked({ eventId: `e${i}`, sortKey: i, line: `line ${i}`, ...extra }),
    );

  it('titles a morning list', () => {
    expect(renderFollowUpMessage(many(3), 'IN_APP').title).toBe(
      '3 follow-ups due today',
    );
    expect(renderFollowUpMessage(many(1), 'IN_APP').title).toBe(
      '1 follow-up due today',
    );
    expect(
      renderFollowUpMessage(many(2, { offsetDays: 1 }), 'IN_APP').title,
    ).toBe('2 follow-ups still open from yesterday');
    expect(
      renderFollowUpMessage(
        [
          ...many(3),
          ...many(2, { offsetDays: 1 }).map((i) => ({
            ...i,
            eventId: `y${i.eventId}`,
          })),
        ],
        'IN_APP',
      ).title,
    ).toBe('5 follow-ups: 3 due today, 2 still open');
  });

  it('shows 5 lines in the app and 20 in an email, then how many more', () => {
    const app = renderFollowUpMessage(many(9), 'IN_APP');
    expect(app.lines).toHaveLength(5);
    expect(app.more).toBe(4);
    const mail = renderFollowUpMessage(many(25), 'EMAIL');
    expect(mail.lines).toHaveLength(20);
    expect(mail.more).toBe(5);
    expect(renderFollowUpMessage(many(5), 'IN_APP').more).toBe(0);
  });

  it('links the list for a morning message', () => {
    expect(renderFollowUpMessage(many(2), 'IN_APP').link).toBe('/follow-ups');
  });

  it('titles a single reminder before a time and links the record', () => {
    const single = checked({
      timing: 'BEFORE_TIME',
      offsetDays: null,
      grouped: false,
      time: '2:30 PM',
      line: 'Call · Lead A · 2:30 PM',
    });
    expect(renderFollowUpMessage([single], 'IN_APP')).toEqual({
      title: 'Call at 2:30 PM',
      lines: ['Call · Lead A · 2:30 PM'],
      link: '/leads/1',
      more: 0,
    });
    expect(
      renderFollowUpMessage([{ ...single, link: null }], 'IN_APP').link,
    ).toBe('/follow-ups');
  });

  it('words a manager message with the person and a filtered link', () => {
    const items = many(2, {
      role: 'REPORTING_MANAGER',
      offsetDays: 2,
      line: 'Sara: Call',
    });
    expect(renderFollowUpMessage(items, 'IN_APP')).toMatchObject({
      title: 'Sara has 2 follow-ups still open',
      link: `/follow-ups?view=DUE&assignee=${ME}`,
    });
  });
});
