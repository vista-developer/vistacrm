import { zonedToInstant } from '../common/company-time';
import type { EventRef, RuleSpec } from '../reminders/reminder.types';
import type { Recipient } from '../users/users.types';
import {
  ServiceDueResolver,
  ServiceOverdueResolver,
} from './service-reminders.resolver';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));
jest.mock('../catalog/catalog.service', () => ({
  CatalogService: class CatalogService {},
}));
let allowed = true;
let seesClient = true;
jest.mock('../common/authorization/has-permission', () => ({
  hasPermission: (_user: unknown, module: string) =>
    module === 'ACCOUNTS' ? seesClient : allowed,
}));
let inScope = true;
let accountsInScope = true;
jest.mock('../common/authorization/owner-scope', () => ({
  ...jest.requireActual<object>('../common/authorization/owner-scope'),
  isInScope: (_user: unknown, module: string) =>
    module === 'ACCOUNTS' ? accountsInScope : inScope,
}));

const ZONE = 'Asia/Dubai';
const at = (d: string, t: string): Date => {
  const i = zonedToInstant(d, t, ZONE);
  if (i === null) throw new Error('bad date');
  return i;
};
// Due Tuesday 12 Jan 2027; "today" is the day the first reminder fires.
const NOW = at('2027-01-05', '08:31');

function rule(extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id: 'r1',
    version: 1,
    timing: 'DAYS_AT_TIME',
    offsetDays: null,
    sendTime: '08:30',
    minutesBefore: null,
    offsetDaysList: [-7, -3, 0],
    channels: ['IN_APP'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
    serviceIds: [],
    ...extra,
  };
}

function event(extra: Partial<EventRef> = {}): EventRef {
  return {
    id: 'e1',
    companyId: 'co',
    subject: 'SERVICE_DUE',
    subjectId: 'w1',
    rule: rule(),
    recipientId: 'sara',
    channel: 'IN_APP',
    fireAt: at('2027-01-05', '08:30'),
    ...extra,
  };
}

type Overrides = {
  status?: string;
  clientService?: string;
  account?: string;
  archivedAt?: Date | null;
  assigneeId?: string;
  manager?: string | null;
  serviceId?: string;
  dueDate?: Date;
  assigneeActive?: boolean;
};

function row(o: Overrides = {}): unknown {
  return {
    id: 'w1',
    companyId: 'co',
    assigneeId: o.assigneeId ?? 'sara',
    serviceId: o.serviceId ?? 'svc-vat',
    status: o.status ?? 'IN_PROGRESS',
    periodStart: new Date('2026-10-01T00:00:00Z'),
    periodEnd: new Date('2026-12-31T00:00:00Z'),
    dueDate: o.dueDate ?? new Date('2027-01-12T00:00:00Z'),
    company: { timezone: ZONE },
    service: { name: 'VAT return filing' },
    assignee: {
      name: 'Sara',
      isActive: o.assigneeActive ?? true,
      reportingManagerId: o.manager === undefined ? 'mgr' : o.manager,
    },
    clientService: { status: o.clientService ?? 'ACTIVE' },
    account: {
      name: 'Acme Trading',
      status: o.account ?? 'ACTIVE',
      archivedAt: o.archivedAt ?? null,
      ownerId: 'sales',
    },
  };
}

function build(
  r: unknown,
  subject: 'SERVICE_DUE' | 'SERVICE_OVERDUE' = 'SERVICE_DUE',
) {
  const findMany = jest.fn(() => Promise.resolve([{ id: 'w1' }]));
  const prisma = {
    serviceCycle: {
      findFirst: jest.fn(() => Promise.resolve(r)),
      findMany,
    },
    company: {
      findUnique: jest.fn(() => Promise.resolve({ timezone: ZONE })),
    },
  };
  const settings = { followUpPlan: () => Promise.resolve({ daysOff: [6, 7] }) };
  const users = {
    moduleAdminIds: jest.fn(() => Promise.resolve(['admin'])),
  };
  const catalog = {
    refs: jest.fn(() =>
      Promise.resolve({
        services: new Map([['svc-vat', { name: 'VAT' }]]),
        packages: new Map(),
      }),
    ),
  };
  const registry = { register: jest.fn() };
  const args = [
    prisma as never,
    settings as never,
    users as never,
    catalog as never,
    registry as never,
  ] as const;
  const resolver =
    subject === 'SERVICE_DUE'
      ? new ServiceDueResolver(...args)
      : new ServiceOverdueResolver(...args);
  return { resolver, prisma, users, catalog, registry };
}

const staff = (id: string): Recipient =>
  ({ id, access: {} }) as unknown as Recipient;

describe('service reminder resolvers: send-time check', () => {
  beforeEach(() => {
    allowed = true;
    seesClient = true;
    inScope = true;
    accountsInScope = true;
  });

  it('reminds the person doing open work, in the words of the plan', async () => {
    const { resolver } = build(row());
    const out = await resolver.check(event(), staff('sara'), NOW);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.item.line).toBe(
        'VAT return filing \u00b7 Acme Trading \u00b7 Oct\u2013Dec 2026 \u00b7 due in 7 days',
      );
      expect(out.item.link).toBe('/services?work=w1');
      expect(out.item.title).toBe(
        'VAT return filing for Acme Trading is due in 7 days',
      );
      expect(out.item.phase).toBe('BEFORE');
      expect(out.item.days).toBe(7);
    }
  });

  it.each(['NOT_STARTED', 'WAITING_DOCUMENTS', 'IN_PROGRESS', 'IN_REVIEW'])(
    'still reminds work that is %s',
    async (status) => {
      const out = await build(row({ status })).resolver.check(
        event(),
        staff('sara'),
        NOW,
      );
      expect(out.ok).toBe(true);
    },
  );

  it('says when work waits for documents', async () => {
    const out = await build(
      row({ status: 'WAITING_DOCUMENTS' }),
    ).resolver.check(event(), staff('sara'), NOW);
    expect(out.ok && out.item.line.endsWith('waiting for documents')).toBe(
      true,
    );
  });

  it.each([
    ['done work', { status: 'DONE' }],
    ['skipped work', { status: 'SKIPPED' }],
    ['a paused service', { clientService: 'PAUSED' }],
    ['an ended service', { clientService: 'ENDED' }],
    ['a client that is not active', { account: 'CHURNED' }],
  ])('stops for %s', async (_name, o) => {
    const out = await build(row(o)).resolver.check(event(), staff('sara'), NOW);
    expect(out).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
  });

  it('stops for an archived client', async () => {
    const out = await build(row({ archivedAt: new Date() })).resolver.check(
      event(),
      staff('sara'),
      NOW,
    );
    expect(out).toEqual({ ok: false, reason: 'RECORD_ARCHIVED' });
  });

  it('treats a hand-changed due date as stale', async () => {
    const out = await build(
      row({ dueDate: new Date('2027-01-20T00:00:00Z') }),
    ).resolver.check(event(), staff('sara'), NOW);
    expect(out).toEqual({ ok: false, reason: 'STALE' });
  });

  it('treats a rule filtered to other services as stale', async () => {
    const out = await build(row()).resolver.check(
      event({ rule: rule({ serviceIds: ['svc-books'] }) }),
      staff('sara'),
      NOW,
    );
    expect(out).toEqual({ ok: false, reason: 'STALE' });
    const same = await build(row()).resolver.check(
      event({ rule: rule({ serviceIds: ['svc-vat'] }) }),
      staff('sara'),
      NOW,
    );
    expect(same.ok).toBe(true);
  });

  it('treats a reassigned piece of work as stale for the old person', async () => {
    const out = await build(row({ assigneeId: 'omar' })).resolver.check(
      event(),
      staff('sara'),
      NOW,
    );
    expect(out).toEqual({ ok: false, reason: 'STALE' });
  });

  it('treats a changed manager as stale for the old manager', async () => {
    const managerRule = rule({ recipientRoles: ['REPORTING_MANAGER'] });
    const out = await build(row({ manager: 'other' })).resolver.check(
      event({ rule: managerRule, recipientId: 'mgr' }),
      staff('mgr'),
      NOW,
    );
    expect(out).toEqual({ ok: false, reason: 'STALE' });
  });

  it('reminds the manager with the person first, and admins from the module list', async () => {
    const managerRule = rule({
      recipientRoles: ['REPORTING_MANAGER', 'ADMINS'],
    });
    const m = await build(row()).resolver.check(
      event({ rule: managerRule, recipientId: 'mgr' }),
      staff('mgr'),
      NOW,
    );
    expect(m.ok && m.item.line.startsWith('Sara: ')).toBe(true);
    const fake = build(row());
    const a = await fake.resolver.check(
      event({ rule: managerRule, recipientId: 'admin' }),
      staff('admin'),
      NOW,
    );
    expect(a.ok && a.item.role).toBe('ADMINS');
    expect(fake.users.moduleAdminIds).toHaveBeenCalledWith(
      'co',
      'CLIENT_SERVICES',
      50,
    );
    const notAdmin = await build(row()).resolver.check(
      event({ rule: managerRule, recipientId: 'x' }),
      staff('x'),
      NOW,
    );
    expect(notAdmin).toEqual({ ok: false, reason: 'STALE' });
  });

  it('marks an inactive assignee in the manager line', async () => {
    const out = await build(row({ assigneeActive: false })).resolver.check(
      event({
        rule: rule({ recipientRoles: ['REPORTING_MANAGER'] }),
        recipientId: 'mgr',
      }),
      staff('mgr'),
      NOW,
    );
    expect(out.ok && out.item.line.startsWith('Sara (inactive): ')).toBe(true);
  });

  it('gives no access to a recipient who cannot see the work any more', async () => {
    inScope = false;
    const out = await build(row()).resolver.check(event(), staff('sara'), NOW);
    expect(out).toEqual({ ok: false, reason: 'NO_ACCESS' });
    inScope = true;
    allowed = false;
    const noView = await build(row()).resolver.check(
      event(),
      staff('sara'),
      NOW,
    );
    expect(noView).toEqual({ ok: false, reason: 'NO_ACCESS' });
  });

  it('names no client the recipient may not see', async () => {
    accountsInScope = false;
    const out = await build(row()).resolver.check(event(), staff('sara'), NOW);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.item.line).toContain('a client');
      expect(out.item.line).not.toContain('Acme');
      expect(JSON.stringify(out.item)).not.toContain('Acme');
    }
  });

  it('refuses yesterday\u2019s event', async () => {
    const out = await build(row()).resolver.check(
      event(),
      staff('sara'),
      at('2027-01-06', '08:00'),
    );
    expect(out).toEqual({ ok: false, reason: 'LATE' });
  });

  it('words overdue work with the days late', async () => {
    const late = at('2027-01-15', '08:31');
    const out = await build(row(), 'SERVICE_OVERDUE').resolver.check(
      event({
        subject: 'SERVICE_OVERDUE',
        rule: rule({ offsetDaysList: [3] }),
        fireAt: at('2027-01-15', '08:30'),
      }),
      staff('sara'),
      late,
    );
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.item.phase).toBe('OVERDUE');
      expect(out.item.line.endsWith('3 days late')).toBe(true);
    }
  });
});

describe('service reminder resolvers: facts and feed', () => {
  it('registers itself and offers the right ranges and roles', () => {
    const due = build(row());
    due.resolver.onModuleInit();
    expect(due.registry.register).toHaveBeenCalledWith(due.resolver);
    expect(due.resolver.dayRange('STAFF')).toEqual({ min: -30, max: 0 });
    expect(due.resolver.dayRange('CLIENT')).toBeNull();
    const over = build(row(), 'SERVICE_OVERDUE');
    expect(over.resolver.dayRange('STAFF')).toEqual({ min: 1, max: 30 });
    expect(over.resolver.dailyRoles).toEqual(['ASSIGNEE', 'REPORTING_MANAGER']);
    expect(over.resolver.groupFamily).toBe('SERVICE');
    expect(over.resolver.serviceFilter).toBe(true);
  });

  it('plans for the person, their manager and the admins', async () => {
    const { resolver } = build(row());
    const facts = await resolver.planFacts('w1');
    expect(facts).toMatchObject({
      companyId: 'co',
      hasTime: false,
      serviceId: 'svc-vat',
      recipients: {
        ASSIGNEE: ['sara'],
        REPORTING_MANAGER: ['mgr'],
        ADMINS: ['admin'],
      },
    });
    expect(facts?.dueAt).toEqual(at('2027-01-12', '00:00'));
  });

  it('has no manager role when the person has no manager', async () => {
    const facts = await build(row({ manager: null })).resolver.planFacts('w1');
    expect(facts?.recipients.REPORTING_MANAGER).toBeUndefined();
  });

  it('plans nothing for work that is not open', async () => {
    const facts = await build(null).resolver.planFacts('w1');
    expect(facts).toBeNull();
  });

  it('asks only for open work of live services and active clients, in the window', async () => {
    const { resolver, prisma } = build(row());
    const ids = await resolver.openIds('co', null, 200);
    expect(ids).toEqual(['w1']);
    const where = (
      prisma.serviceCycle.findMany.mock.calls[0] as unknown as [
        { where: Record<string, unknown> },
      ]
    )[0].where;
    expect(where).toMatchObject({
      companyId: 'co',
      status: {
        in: ['NOT_STARTED', 'WAITING_DOCUMENTS', 'IN_PROGRESS', 'IN_REVIEW'],
      },
      clientService: { status: 'ACTIVE' },
      account: { status: 'ACTIVE', archivedAt: null },
    });
    const due = where.dueDate as { gte: Date; lte: Date };
    const days = (due.lte.getTime() - due.gte.getTime()) / 86_400_000;
    expect(days).toBe(62);
  });

  it('knows which service ids exist for the company', async () => {
    const { resolver, catalog } = build(row());
    const known = await resolver.knownServiceIds('co', ['svc-vat', 'nope']);
    expect(known).toEqual(['svc-vat']);
    expect(catalog.refs).toHaveBeenCalledWith('co', {
      serviceIds: ['svc-vat', 'nope'],
      packageIds: [],
    });
  });

  it('puts the change of either the work or its service on the feed', async () => {
    const work = new Date('2027-01-01T10:00:00Z');
    const service = new Date('2027-01-02T10:00:00Z');
    const { resolver, prisma } = build(row());
    prisma.serviceCycle.findMany.mockResolvedValueOnce([
      { id: 'w1', updatedAt: work, clientService: { updatedAt: service } },
    ] as never);
    const out = await resolver.changedSince(new Date(0), null, 200);
    expect(out).toEqual([{ id: 'w1', changedAt: service }]);
  });
});
