import { zonedToInstant } from '../common/company-time';
import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { ReminderRegistry } from '../reminders/reminder.registry';
import type { EventRef, RuleSpec } from '../reminders/reminder.types';
import type { SettingsService } from '../settings/settings.service';
import type { Recipient } from '../users/users.types';
import {
  QuotationExpiryResolver,
  QuotationNoResponseResolver,
} from './quotation-reminders.resolver';

const COMPANY = 'company-1';
const ZONE = 'Asia/Dubai';
const OWNER = 'user-owner';
const BOSS = 'user-boss';
const OTHER = 'user-other';
const QUOTATION = 'quotation-1';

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

const SALES = person(OWNER, { QUOTATIONS: { view: true, scope: 'OWN' } });
const MANAGER = person(BOSS, { QUOTATIONS: { view: true, scope: 'TEAM' } }, [
  BOSS,
  OWNER,
]);

function rule(extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id: 'rule-1',
    version: 1,
    timing: 'DAY_AT_TIME',
    offsetDays: -2,
    sendTime: '08:30',
    minutesBefore: null,
    offsetDaysList: [],
    channels: ['IN_APP'],
    recipientRoles: ['OWNER'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

type Row = Record<string, unknown>;

/** Valid until Thursday 24 Dec 2026; sent Saturday 19 Dec 2026. */
function row(extra: Row = {}, deal: Row = {}): Row {
  return {
    id: QUOTATION,
    companyId: COMPANY,
    number: 'QT-2026-0001',
    version: 1,
    status: 'SENT',
    currency: 'AED',
    total: new Prisma.Decimal('5250'),
    validUntil: new Date('2026-12-24T00:00:00.000Z'),
    sentAt: at('2026-12-19', '10:00'),
    company: { timezone: ZONE },
    deal: {
      title: 'Audit 2026',
      ownerId: OWNER,
      archivedAt: null,
      stage: { type: 'OPEN' },
      owner: { name: 'Sara', reportingManagerId: BOSS },
      ...deal,
    },
    ...extra,
  };
}

type Fake = {
  prisma: PrismaService;
  findFirst: jest.Mock;
  findMany: jest.Mock;
};

function fake(stored: Row | null, many: Row[] = []): Fake {
  const findFirst = jest.fn(() => Promise.resolve(stored));
  const findMany = jest.fn(() => Promise.resolve(many));
  const prisma = {
    quotation: { findFirst, findMany },
  } as unknown as PrismaService;
  return { prisma, findFirst, findMany };
}

const settings = {
  followUpPlan: () => Promise.resolve({ daysOff: [6, 7] }),
} as unknown as SettingsService;

function expiry(stored: Row | null, many: Row[] = []) {
  const f = fake(stored, many);
  return {
    ...f,
    resolver: new QuotationExpiryResolver(
      f.prisma,
      settings,
      new ReminderRegistry(),
    ),
  };
}

function noResponse(stored: Row | null) {
  const f = fake(stored);
  return {
    ...f,
    resolver: new QuotationNoResponseResolver(
      f.prisma,
      settings,
      new ReminderRegistry(),
    ),
  };
}

function ref(
  ruleSpec: RuleSpec,
  fireAt: Date,
  recipientId = OWNER,
  subject: EventRef['subject'] = 'QUOTATION_EXPIRY',
): EventRef {
  return {
    id: 'event-1',
    companyId: COMPANY,
    subject,
    subjectId: QUOTATION,
    rule: ruleSpec,
    recipientId,
    channel: 'IN_APP',
    fireAt,
  };
}

const EXPIRY_FIRE = at('2026-12-22', '08:30');
const EXPIRY_NOW = at('2026-12-22', '08:31');
const NO_RESPONSE_RULE = rule({ offsetDays: 3 });
const NO_RESPONSE_FIRE = at('2026-12-22', '08:30');

describe('quotation resolvers: registration and shape', () => {
  it('registers under their subjects with the plan recipients and no own time', () => {
    const registry = new ReminderRegistry();
    const a = new QuotationExpiryResolver(
      fake(null).prisma,
      settings,
      registry,
    );
    const b = new QuotationNoResponseResolver(
      fake(null).prisma,
      settings,
      registry,
    );
    a.onModuleInit();
    b.onModuleInit();
    expect(registry.find('QUOTATION_EXPIRY')).toBe(a);
    expect(registry.find('QUOTATION_NO_RESPONSE')).toBe(b);
    for (const resolver of [a, b]) {
      expect(resolver.recipientRoles).toEqual(['OWNER', 'REPORTING_MANAGER']);
      expect(resolver.hasOwnTime).toBe(false);
    }
  });

  it('only no-response has a minimum offset (1 day after sending)', () => {
    const a = expiry(null).resolver;
    const b = noResponse(null).resolver;
    expect(a.minOffsetDays).toBeUndefined();
    expect(b.minOffsetDays).toBe(1);
  });
});

describe('planFacts', () => {
  it('anchors expiry on the start of the valid-until day, company time', async () => {
    const { resolver } = expiry(row());
    const facts = await resolver.planFacts(QUOTATION);
    expect(facts).toEqual({
      companyId: COMPANY,
      timeZone: ZONE,
      dueAt: at('2026-12-24', '00:00'),
      hasTime: false,
      recipients: { OWNER: [OWNER], REPORTING_MANAGER: [BOSS] },
    });
  });

  it('anchors no-response on the sending moment', async () => {
    const { resolver } = noResponse(row());
    const facts = await resolver.planFacts(QUOTATION);
    expect(facts?.dueAt).toEqual(at('2026-12-19', '10:00'));
    expect(facts?.hasTime).toBe(false);
    expect(facts?.recipients).toEqual({
      OWNER: [OWNER],
      REPORTING_MANAGER: [BOSS],
    });
  });

  it('leaves out the manager role when the owner has no reporting manager', async () => {
    const { resolver } = expiry(
      row({}, { owner: { name: 'Sara', reportingManagerId: null } }),
    );
    expect((await resolver.planFacts(QUOTATION))?.recipients).toEqual({
      OWNER: [OWNER],
    });
  });

  it('plans nothing for a missing, closed or archived subject', async () => {
    expect(await expiry(null).resolver.planFacts(QUOTATION)).toBeNull();
  });

  it('asks only for SENT quotations on open, unarchived deals', async () => {
    const { resolver, findFirst } = expiry(row());
    await resolver.planFacts(QUOTATION);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: QUOTATION,
          status: 'SENT',
          deal: { archivedAt: null, stage: { type: 'OPEN' } },
        },
      }),
    );
  });

  it('plans nothing for a sent quotation with no sending time', async () => {
    const { resolver } = noResponse(row({ sentAt: null }));
    expect(await resolver.planFacts(QUOTATION)).toBeNull();
  });
});

describe('openIds and changedSince', () => {
  it('lists SENT quotations of one company on open, unarchived deals', async () => {
    const { resolver, findMany } = expiry(null, [{ id: 'a' }, { id: 'b' }]);
    expect(await resolver.openIds(COMPANY, 'x', 10)).toEqual(['a', 'b']);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          companyId: COMPANY,
          status: 'SENT',
          deal: { archivedAt: null, stage: { type: 'OPEN' } },
          id: { gt: 'x' },
        },
        take: 10,
        orderBy: { id: 'asc' },
      }),
    );
  });

  it('feeds changes of the quotation and of its deal, with the later stamp', async () => {
    const early = new Date('2026-12-20T00:00:00Z');
    const late = new Date('2026-12-21T00:00:00Z');
    const { resolver, findMany } = expiry(null, [
      { id: 'a', updatedAt: early, deal: { updatedAt: late } },
      { id: 'b', updatedAt: late, deal: { updatedAt: early } },
    ]);
    const since = new Date('2026-12-19T00:00:00Z');
    expect(await resolver.changedSince(since, null, 5)).toEqual([
      { id: 'a', changedAt: late },
      { id: 'b', changedAt: late },
    ]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { updatedAt: { gte: since } },
            { deal: { updatedAt: { gte: since } } },
          ],
        },
      }),
    );
  });
});

describe('check (expiry)', () => {
  it('passes a sent quotation on its reminder day and words it without contact data', async () => {
    const { resolver } = expiry(row());
    const result = await resolver.check(
      ref(rule(), EXPIRY_FIRE),
      SALES,
      EXPIRY_NOW,
    );
    expect(result).toMatchObject({
      ok: true,
      item: {
        role: 'OWNER',
        line: 'QT-2026-0001 v1 · Audit 2026 · AED 5,250.00',
        link: `/quotations/${QUOTATION}`,
      },
    });
    if (result.ok) {
      const message = resolver.render([result.item], SALES, 'EMAIL');
      expect(message.title).toBe('Quotation expires in 2 days');
      expect(JSON.stringify(message)).not.toMatch(/@|example\.test/);
    }
  });

  it('looks the quotation up inside the event company', async () => {
    const { resolver, findFirst } = expiry(row());
    await resolver.check(ref(rule(), EXPIRY_FIRE), SALES, EXPIRY_NOW);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: QUOTATION, companyId: COMPANY },
      }),
    );
  });

  it.each(['DRAFT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED'])(
    'skips a %s quotation as SUBJECT_CLOSED',
    async (status) => {
      const result = await expiry(row({ status })).resolver.check(
        ref(rule(), EXPIRY_FIRE),
        SALES,
        EXPIRY_NOW,
      );
      expect(result).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
    },
  );

  it('skips a missing (deleted or other company) quotation as SUBJECT_CLOSED', async () => {
    const result = await expiry(null).resolver.check(
      ref(rule(), EXPIRY_FIRE),
      SALES,
      EXPIRY_NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
  });

  it.each(['WON', 'LOST'])(
    'skips a deal that is %s as SUBJECT_CLOSED',
    async (type) => {
      const result = await expiry(row({}, { stage: { type } })).resolver.check(
        ref(rule(), EXPIRY_FIRE),
        SALES,
        EXPIRY_NOW,
      );
      expect(result).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
    },
  );

  it('skips an archived deal as RECORD_ARCHIVED', async () => {
    const result = await expiry(
      row({}, { archivedAt: new Date() }),
    ).resolver.check(ref(rule(), EXPIRY_FIRE), SALES, EXPIRY_NOW);
    expect(result).toEqual({ ok: false, reason: 'RECORD_ARCHIVED' });
  });

  it('skips the old owner after the deal was reassigned as STALE', async () => {
    const result = await expiry(
      row(
        {},
        { ownerId: OTHER, owner: { name: 'Omar', reportingManagerId: BOSS } },
      ),
    ).resolver.check(ref(rule(), EXPIRY_FIRE), SALES, EXPIRY_NOW);
    expect(result).toEqual({ ok: false, reason: 'STALE' });
  });

  it('skips the old manager when the owner now reports to someone else as STALE', async () => {
    const result = await expiry(
      row({}, { owner: { name: 'Sara', reportingManagerId: OTHER } }),
    ).resolver.check(
      ref(rule({ recipientRoles: ['REPORTING_MANAGER'] }), EXPIRY_FIRE, BOSS),
      MANAGER,
      EXPIRY_NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'STALE' });
  });

  it('skips a reminder planned for the old valid-until date as STALE', async () => {
    const moved = row({ validUntil: new Date('2026-12-31T00:00:00.000Z') });
    const result = await expiry(moved).resolver.check(
      ref(rule(), EXPIRY_FIRE),
      SALES,
      EXPIRY_NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'STALE' });
  });

  it('skips a recipient role the rule does not include as STALE', async () => {
    const result = await expiry(row()).resolver.check(
      ref(rule({ recipientRoles: ['REPORTING_MANAGER'] }), EXPIRY_FIRE),
      SALES,
      EXPIRY_NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'STALE' });
  });

  it('skips a recipient without Quotations view as NO_ACCESS', async () => {
    const noAccess = person(OWNER, { DEALS: { view: true, scope: 'OWN' } });
    const result = await expiry(row()).resolver.check(
      ref(rule(), EXPIRY_FIRE),
      noAccess,
      EXPIRY_NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'NO_ACCESS' });
  });

  it('skips a manager whose Quotations scope does not reach the owner as NO_ACCESS', async () => {
    const ownScope = person(BOSS, {
      QUOTATIONS: { view: true, scope: 'OWN' },
    });
    const result = await expiry(row()).resolver.check(
      ref(rule({ recipientRoles: ['REPORTING_MANAGER'] }), EXPIRY_FIRE, BOSS),
      ownScope,
      EXPIRY_NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'NO_ACCESS' });
  });

  it('lets a manager with Team scope see it, led by the owner name', async () => {
    const result = await expiry(row()).resolver.check(
      ref(rule({ recipientRoles: ['REPORTING_MANAGER'] }), EXPIRY_FIRE, BOSS),
      MANAGER,
      EXPIRY_NOW,
    );
    expect(result).toMatchObject({
      ok: true,
      item: {
        role: 'REPORTING_MANAGER',
        line: 'Sara: QT-2026-0001 v1 · Audit 2026 · AED 5,250.00',
      },
    });
  });

  it('is LATE the day after the reminder day', async () => {
    const result = await expiry(row()).resolver.check(
      ref(rule(), EXPIRY_FIRE),
      SALES,
      at('2026-12-23', '08:31'),
    );
    expect(result).toEqual({ ok: false, reason: 'LATE' });
  });

  it('titles a same-day reminder "expires today"', async () => {
    const today = rule({ offsetDays: 0 });
    const fire = at('2026-12-24', '08:30');
    const { resolver } = expiry(row());
    const result = await resolver.check(
      ref(today, fire),
      SALES,
      at('2026-12-24', '08:31'),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(resolver.render([result.item], SALES, 'IN_APP').title).toBe(
        'Quotation expires today',
      );
    }
  });
});

describe('check (no response)', () => {
  const NOW = at('2026-12-22', '08:31');

  it('passes a still-sent quotation three days after sending and says how long ago', async () => {
    const { resolver } = noResponse(row());
    const result = await resolver.check(
      ref(NO_RESPONSE_RULE, NO_RESPONSE_FIRE, OWNER, 'QUOTATION_NO_RESPONSE'),
      SALES,
      NOW,
    );
    expect(result).toMatchObject({
      ok: true,
      item: {
        line: 'QT-2026-0001 v1 · Audit 2026 · sent 3 days ago',
        link: `/quotations/${QUOTATION}`,
      },
    });
    if (result.ok) {
      expect(resolver.render([result.item], SALES, 'IN_APP').title).toBe(
        'No answer on a quotation',
      );
    }
  });

  it.each(['ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED'])(
    'never reminds once the quotation is %s (answered or closed)',
    async (status) => {
      const result = await noResponse(row({ status })).resolver.check(
        ref(NO_RESPONSE_RULE, NO_RESPONSE_FIRE, OWNER, 'QUOTATION_NO_RESPONSE'),
        SALES,
        NOW,
      );
      expect(result).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
    },
  );

  it('skips archived deals, reassigned owners and recipients without access', async () => {
    const event = ref(
      NO_RESPONSE_RULE,
      NO_RESPONSE_FIRE,
      OWNER,
      'QUOTATION_NO_RESPONSE',
    );
    expect(
      await noResponse(row({}, { archivedAt: new Date() })).resolver.check(
        event,
        SALES,
        NOW,
      ),
    ).toEqual({ ok: false, reason: 'RECORD_ARCHIVED' });
    expect(
      await noResponse(
        row(
          {},
          { ownerId: OTHER, owner: { name: 'O', reportingManagerId: null } },
        ),
      ).resolver.check(event, SALES, NOW),
    ).toEqual({ ok: false, reason: 'STALE' });
    expect(
      await noResponse(row()).resolver.check(event, person(OWNER, {}), NOW),
    ).toEqual({ ok: false, reason: 'NO_ACCESS' });
  });

  it('is STALE when the quotation was sent again at another moment (anchor moved)', async () => {
    const resent = row({ sentAt: at('2026-12-20', '10:00') });
    const result = await noResponse(resent).resolver.check(
      ref(NO_RESPONSE_RULE, NO_RESPONSE_FIRE, OWNER, 'QUOTATION_NO_RESPONSE'),
      SALES,
      NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'STALE' });
  });
});
