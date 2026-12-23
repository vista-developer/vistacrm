import { BadRequestException, ConflictException } from '@nestjs/common';
import { REMINDER_RULES_PER_SUBJECT_MAX } from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';
import {
  assertRuleFields,
  isSameReminder,
  type RuleFields,
} from './reminder-rule-checks';
import {
  MSG_RULE_CHANGED,
  MSG_RULE_DUPLICATE,
  MSG_RULE_LIMIT,
  ReminderRulesService,
} from './reminder-rules.service';
import { ReminderRegistry } from './reminder.registry';
import type { ReminderResolver } from './reminder.types';
import type { CreateReminderRuleDto } from './dto/reminder-rule-fields.dto';

const FULL = {
  hasOwnTime: true,
  recipientRoles: ['ASSIGNEE', 'REPORTING_MANAGER'],
} as const;
const DATE_ONLY = { hasOwnTime: false, recipientRoles: ['ASSIGNEE'] } as const;

function day(extra: Partial<RuleFields> = {}): RuleFields {
  return {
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

function before(extra: Partial<RuleFields> = {}): RuleFields {
  return {
    timing: 'BEFORE_TIME',
    offsetDays: null,
    sendTime: null,
    minutesBefore: 15,
    offsetDaysList: [],
    channels: ['IN_APP'],
    recipientRoles: ['ASSIGNEE'],
    grouped: false,
    isActive: true,
    ...extra,
  };
}

function fieldOf(action: () => void): string | undefined {
  try {
    action();
  } catch (error) {
    if (error instanceof BadRequestException) {
      const body = error.getResponse() as {
        fieldErrors?: Record<string, string[]>;
      };
      return Object.keys(body.fieldErrors ?? {})[0];
    }
    throw error;
  }
  return undefined;
}

describe('assertRuleFields', () => {
  it('accepts a rule on a set day and a rule before a time', () => {
    expect(fieldOf(() => assertRuleFields(day(), {}, FULL))).toBeUndefined();
    expect(fieldOf(() => assertRuleFields(before(), {}, FULL))).toBeUndefined();
  });

  it('refuses minutes on a set-day rule, on that field', () => {
    expect(
      fieldOf(() =>
        assertRuleFields(
          day({ minutesBefore: 15 }),
          { minutesBefore: 15 },
          FULL,
        ),
      ),
    ).toBe('minutesBefore');
  });

  it('refuses a day or a time on a before-its-time rule, on that field', () => {
    expect(
      fieldOf(() =>
        assertRuleFields(before({ offsetDays: 1 }), { offsetDays: 1 }, FULL),
      ),
    ).toBe('offsetDays');
    expect(
      fieldOf(() =>
        assertRuleFields(
          before({ sendTime: '08:30' }),
          { sendTime: '08:30' },
          FULL,
        ),
      ),
    ).toBe('sendTime');
  });

  it('needs the fields of its own timing', () => {
    expect(
      fieldOf(() => assertRuleFields(day({ offsetDays: null }), {}, FULL)),
    ).toBe('offsetDays');
    expect(
      fieldOf(() => assertRuleFields(day({ sendTime: null }), {}, FULL)),
    ).toBe('sendTime');
    expect(
      fieldOf(() =>
        assertRuleFields(before({ minutesBefore: null }), {}, FULL),
      ),
    ).toBe('minutesBefore');
  });

  it('refuses a time-based rule for a subject with no time of its own', () => {
    expect(fieldOf(() => assertRuleFields(before(), {}, DATE_ONLY))).toBe(
      'timing',
    );
    expect(
      fieldOf(() => assertRuleFields(day(), {}, DATE_ONLY)),
    ).toBeUndefined();
  });

  it('refuses a role the subject does not support', () => {
    expect(
      fieldOf(() =>
        assertRuleFields(
          day({ recipientRoles: ['REPORTING_MANAGER'] }),
          {},
          DATE_ONLY,
        ),
      ),
    ).toBe('recipientRoles');
  });

  it('refuses grouping with before-its-time', () => {
    expect(
      fieldOf(() =>
        assertRuleFields(before({ grouped: true }), { grouped: true }, FULL),
      ),
    ).toBe('grouped');
  });
});

describe('isSameReminder', () => {
  it('ignores the order of roles and channels, and the grouping and switch', () => {
    const a = day({
      channels: ['IN_APP', 'EMAIL'],
      recipientRoles: ['ASSIGNEE', 'REPORTING_MANAGER'],
    });
    const b = day({
      channels: ['EMAIL', 'IN_APP'],
      recipientRoles: ['REPORTING_MANAGER', 'ASSIGNEE'],
      grouped: false,
      isActive: false,
    });
    expect(isSameReminder(a, b)).toBe(true);
  });

  it('tells apart another day, time, minutes, role or channel', () => {
    expect(isSameReminder(day(), day({ offsetDays: 1 }))).toBe(false);
    expect(isSameReminder(day(), day({ sendTime: '09:00' }))).toBe(false);
    expect(isSameReminder(before(), before({ minutesBefore: 30 }))).toBe(false);
    expect(
      isSameReminder(day(), day({ recipientRoles: ['REPORTING_MANAGER'] })),
    ).toBe(false);
    expect(isSameReminder(day(), day({ channels: ['EMAIL'] }))).toBe(false);
  });
});

// --- the service, with a small fake of the database ---------------------------

type StoredRule = {
  id: string;
  subject: 'FOLLOW_UP_DUE';
  version: number;
  createdById: string | null;
  updatedAt: Date;
} & RuleFields;

const USER = {
  id: 'u1',
  companyId: 'c1',
  isSuperAdmin: false,
  companyRole: { id: 'r', code: 'ADMIN', name: 'Admin', systemRole: null },
  permissions: { REMINDERS: { configure: true } },
} as unknown as AuthUser;

function stored(id: string, fields: RuleFields, version = 1): StoredRule {
  return {
    id,
    subject: 'FOLLOW_UP_DUE',
    version,
    createdById: null,
    updatedAt: new Date('2026-12-18T00:00:00.000Z'),
    ...fields,
    serviceIds: fields.serviceIds ?? [],
  };
}

function build(rules: StoredRule[]): {
  service: ReminderRulesService;
  rules: StoredRule[];
  audit: jest.Mock;
  deletedEvents: jest.Mock;
} {
  const audit = jest.fn(() => Promise.resolve());
  const deletedEvents = jest.fn(() => Promise.resolve({ count: 0 }));
  const tx = {
    $executeRaw: () => Promise.resolve(0),
    $queryRaw: (_strings: TemplateStringsArray, id: string) =>
      Promise.resolve(rules.some((r) => r.id === id) ? [{ id }] : []),
    reminderRule: {
      findMany: () => Promise.resolve([...rules]),
      findFirst: ({ where }: { where: { id: string } }) =>
        Promise.resolve(rules.find((r) => r.id === where.id) ?? null),
      create: ({ data }: { data: Record<string, unknown> }) => {
        const created = {
          ...(data as unknown as StoredRule),
          id: 'new',
          version: 1,
          updatedAt: new Date(),
        };
        rules.push(created);
        return Promise.resolve(created);
      },
      update: ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown> & { version: { increment: number } };
      }) => {
        const index = rules.findIndex((r) => r.id === where.id);
        const current = rules[index];
        const { version, ...rest } = data;
        const next = {
          ...current,
          ...(rest as unknown as Partial<StoredRule>),
          version: current.version + version.increment,
        };
        rules[index] = next;
        return Promise.resolve(next);
      },
      delete: () => Promise.resolve({}),
    },
    reminderEvent: { deleteMany: deletedEvents },
  };
  const prisma = {
    $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as PrismaService;
  const registry = new ReminderRegistry();
  registry.register({
    subject: 'FOLLOW_UP_DUE',
    recipientRoles: FULL.recipientRoles,
    hasOwnTime: true,
  } as unknown as ReminderResolver);
  const service = new ReminderRulesService(
    prisma,
    { record: audit } as unknown as AuditService,
    registry,
  );
  return { service, rules, audit, deletedEvents };
}

function createDto(
  extra: Partial<CreateReminderRuleDto> = {},
): CreateReminderRuleDto {
  return {
    subject: 'FOLLOW_UP_DUE',
    timing: 'DAY_AT_TIME',
    offsetDays: 3,
    sendTime: '09:00',
    channels: ['IN_APP'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

describe('ReminderRulesService', () => {
  it('creates a rule with version 1 and writes an audit row', async () => {
    const { service, audit } = build([]);
    const item = await service.create(USER, createDto());
    expect(item).toMatchObject({
      version: 1,
      isDefault: false,
      actions: { edit: true, delete: true },
    });
    expect(audit).toHaveBeenCalledTimes(1);
  });

  it('refuses a duplicate, in any order of roles and channels', async () => {
    const { service } = build([
      stored(
        'r1',
        day({
          offsetDays: 3,
          sendTime: '09:00',
          channels: ['IN_APP', 'EMAIL'],
        }),
      ),
    ]);
    await expect(
      service.create(USER, createDto({ channels: ['EMAIL', 'IN_APP'] })),
    ).rejects.toThrow(new ConflictException(MSG_RULE_DUPLICATE));
  });

  it('refuses an eleventh rule for a subject', async () => {
    const many = Array.from(
      { length: REMINDER_RULES_PER_SUBJECT_MAX },
      (_, i) => stored(`r${i}`, day({ offsetDays: i, sendTime: '08:30' })),
    );
    const { service } = build(many);
    await expect(
      service.create(USER, createDto({ offsetDays: 25 })),
    ).rejects.toThrow(new ConflictException(MSG_RULE_LIMIT));
  });

  it('refuses a field of the other timing on create', async () => {
    const { service } = build([]);
    await expect(
      service.create(
        USER,
        createDto({ timing: 'BEFORE_TIME', minutesBefore: 15, grouped: false }),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses a stale version on update and on delete', async () => {
    const { service } = build([stored('r1', day(), 2)]);
    await expect(
      service.update(USER, 'r1', { isActive: false, version: 1 }),
    ).rejects.toThrow(new ConflictException(MSG_RULE_CHANGED));
    await expect(service.remove(USER, 'r1', { version: 1 })).rejects.toThrow(
      new ConflictException(MSG_RULE_CHANGED),
    );
  });

  it('raises the version, removes untaken pending events and audits only the changed fields', async () => {
    const { service, audit, deletedEvents } = build([stored('r1', day())]);
    const item = await service.update(USER, 'r1', {
      sendTime: '09:15',
      version: 1,
    });
    expect(item).toMatchObject({ version: 2, sendTime: '09:15' });
    expect(deletedEvents).toHaveBeenCalledWith({
      where: { ruleId: 'r1', status: 'PENDING', attempts: 0 },
    });
    const calls = audit.mock.calls as unknown as [
      unknown,
      unknown,
      { before: object; after: object }[],
    ][];
    expect(calls[0]?.[2][0]).toMatchObject({
      before: { sendTime: '08:30' },
      after: { sendTime: '09:15' },
    });
  });

  it('changes nothing, and does not raise the version, when nothing differs', async () => {
    const { service, audit, deletedEvents } = build([stored('r1', day())]);
    const item = await service.update(USER, 'r1', {
      sendTime: '08:30',
      version: 1,
    });
    expect(item.version).toBe(1);
    expect(audit).not.toHaveBeenCalled();
    expect(deletedEvents).not.toHaveBeenCalled();
  });

  it('moves a rule to before-its-time with its own fields and drops the day and grouping', async () => {
    const { service } = build([stored('r1', day())]);
    const item = await service.update(USER, 'r1', {
      timing: 'BEFORE_TIME',
      minutesBefore: 30,
      version: 1,
    });
    expect(item).toMatchObject({
      timing: 'BEFORE_TIME',
      minutesBefore: 30,
      offsetDays: null,
      sendTime: null,
      grouped: false,
    });
  });

  it('refuses a move to a timing without its fields, and an empty update', async () => {
    const { service } = build([stored('r1', day())]);
    await expect(
      service.update(USER, 'r1', { timing: 'BEFORE_TIME', version: 1 }),
    ).rejects.toThrow(BadRequestException);
    await expect(service.update(USER, 'r1', { version: 1 })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('answers 404 for a rule of nobody in this company', async () => {
    const { service } = build([]);
    await expect(
      service.update(USER, 'missing', { isActive: false, version: 1 }),
    ).rejects.toThrow('Reminder not found');
  });
});

describe('assertRuleFields for the quotation subjects', () => {
  const EXPIRY = {
    hasOwnTime: false,
    recipientRoles: ['OWNER', 'REPORTING_MANAGER'],
  } as const;
  const NO_RESPONSE = { ...EXPIRY, minOffsetDays: 1 } as const;

  it('allows days before the valid-until day for expiry', () => {
    expect(
      fieldOf(() =>
        assertRuleFields(
          day({ offsetDays: -2, recipientRoles: ['OWNER'] }),
          {},
          EXPIRY,
        ),
      ),
    ).toBeUndefined();
  });

  it('refuses a time-based rule on a subject without its own time', () => {
    expect(
      fieldOf(() =>
        assertRuleFields(before({ recipientRoles: ['OWNER'] }), {}, EXPIRY),
      ),
    ).toBeDefined();
  });

  it('needs 1 day or more after sending for no response', () => {
    expect(
      fieldOf(() =>
        assertRuleFields(
          day({ offsetDays: 0, recipientRoles: ['OWNER'] }),
          {},
          NO_RESPONSE,
        ),
      ),
    ).toBe('offsetDays');
    expect(
      fieldOf(() =>
        assertRuleFields(
          day({ offsetDays: -1, recipientRoles: ['OWNER'] }),
          {},
          NO_RESPONSE,
        ),
      ),
    ).toBe('offsetDays');
    expect(
      fieldOf(() =>
        assertRuleFields(
          day({ offsetDays: 1, recipientRoles: ['OWNER'] }),
          {},
          NO_RESPONSE,
        ),
      ),
    ).toBeUndefined();
  });

  it('refuses a role the subject does not offer', () => {
    expect(
      fieldOf(() =>
        assertRuleFields(
          day({ recipientRoles: ['ASSIGNEE'] }),
          {},
          NO_RESPONSE,
        ),
      ),
    ).toBeDefined();
  });
});
