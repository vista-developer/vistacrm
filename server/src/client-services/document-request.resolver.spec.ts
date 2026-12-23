import { zonedToInstant } from '../common/company-time';
import type {
  ContactRecipient,
  EventRef,
  RuleSpec,
} from '../reminders/reminder.types';
import { DocumentRequestResolver } from './document-request.resolver';

jest.mock('../contacts/contacts.service', () => ({
  ContactsService: class ContactsService {},
}));

const ZONE = 'Asia/Dubai';
const at = (d: string, t: string): Date => {
  const i = zonedToInstant(d, t, ZONE);
  if (i === null) throw new Error('bad date');
  return i;
};
// Asked Wed 3 Feb 2027; the 3-day reminder is Sat 6 Feb? Days off are Sat and Sun (6, 7), so it moves to Mon 8 Feb.
const REQUESTED = at('2027-02-03', '10:00');
const FIRE = at('2027-02-08', '09:00');
const NOW = at('2027-02-08', '09:01');

function rule(extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id: 'r1',
    version: 1,
    timing: 'DAYS_AT_TIME',
    offsetDays: null,
    sendTime: '09:00',
    minutesBefore: null,
    offsetDaysList: [3, 7, 14],
    channels: ['EMAIL'],
    recipientRoles: ['CLIENT_DOCUMENT_CONTACTS'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

function event(extra: Partial<EventRef> = {}): EventRef {
  return {
    id: 'e1',
    companyId: 'co',
    subject: 'DOCUMENT_REQUEST',
    subjectId: 'q1',
    rule: rule(),
    recipientId: null,
    contactId: 'ct1',
    channel: 'EMAIL',
    fireAt: FIRE,
    ...extra,
  };
}

const CONTACT: ContactRecipient = {
  id: 'ct1',
  companyId: 'co',
  accountId: 'acc',
  name: 'Omar',
  email: 'omar@client.test',
  isBillingContact: false,
  isDocumentsContact: true,
  isPrimary: false,
  archived: false,
};

type Overrides = {
  closedAt?: Date | null;
  workStatus?: string;
  service?: string;
  account?: string;
  archivedAt?: Date | null;
  emailedAt?: Date | null;
  emailStartedAt?: Date | null;
  assigneeActive?: boolean;
};

function row(o: Overrides = {}): unknown {
  return {
    id: 'q1',
    companyId: 'co',
    accountId: 'acc',
    message: 'Bank statements',
    sendBy: new Date('2027-02-20T00:00:00Z'),
    requestedAt: REQUESTED,
    emailedAt:
      o.emailedAt === undefined
        ? new Date('2027-02-03T06:00:00Z')
        : o.emailedAt,
    emailStartedAt: o.emailStartedAt ?? null,
    closedAt: o.closedAt ?? null,
    company: { timezone: ZONE },
    account: {
      status: o.account ?? 'ACTIVE',
      archivedAt: o.archivedAt ?? null,
    },
    serviceCycle: {
      status: o.workStatus ?? 'WAITING_DOCUMENTS',
      periodStart: new Date('2027-01-01T00:00:00Z'),
      periodEnd: new Date('2027-03-31T00:00:00Z'),
      service: { name: 'VAT return filing' },
      assignee: {
        id: 'sara',
        email: 'sara@firm.test',
        isActive: o.assigneeActive ?? true,
      },
      clientService: { status: o.service ?? 'ACTIVE' },
    },
  };
}

function build(r: unknown, documentIds: string[] = ['ct1']) {
  const prisma = {
    documentRequest: {
      findFirst: jest.fn(() => Promise.resolve(r)),
      findMany: jest.fn(() => Promise.resolve([{ id: 'q1' }])),
    },
  };
  const settings = {
    followUpPlan: () => Promise.resolve({ daysOff: [6, 7] }),
    companyProfile: () =>
      Promise.resolve({ legalName: 'Vista LLC', email: 'info@vista.test' }),
  };
  const contacts = {
    documentContactIds: jest.fn(() => Promise.resolve(documentIds)),
  };
  const registry = { register: jest.fn() };
  const resolver = new DocumentRequestResolver(
    prisma as never,
    settings as never,
    contacts as never,
    registry as never,
  );
  return { resolver, prisma, contacts, registry };
}

describe('DocumentRequestResolver facts', () => {
  it('is a client-only subject with its own role, days and group family', () => {
    const { resolver } = build(row());
    expect(resolver.recipientRoles).toEqual([]);
    expect(resolver.clientRole).toBe('CLIENT_DOCUMENT_CONTACTS');
    expect(resolver.groupFamily).toBe('DOCUMENT_REQUEST');
    expect(resolver.dayRange('CLIENT')).toEqual({ min: 1, max: 30 });
    expect(resolver.dayRange('STAFF')).toBeNull();
    expect(resolver.dayMessage()).toBe('Choose 1 to 30 days after asking');
  });

  it('registers itself', () => {
    const { resolver, registry } = build(row());
    resolver.onModuleInit();
    expect(registry.register).toHaveBeenCalledWith(resolver);
  });

  it('plans for the documents contacts, from the day of asking', async () => {
    const { resolver, contacts } = build(row(), ['ct1', 'ct2']);
    const facts = await resolver.planFacts('q1');
    expect(contacts.documentContactIds).toHaveBeenCalledWith('co', 'acc', 10);
    expect(facts?.recipients).toEqual({
      CLIENT_DOCUMENT_CONTACTS: ['ct1', 'ct2'],
    });
    expect(facts?.dueAt).toEqual(at('2027-02-03', '00:00'));
  });

  it('plans nothing for a request that is gone or closed', async () => {
    const { resolver } = build(null);
    expect(await resolver.planFacts('q1')).toBeNull();
  });

  it('lists open requests only, by id', async () => {
    const { resolver, prisma } = build(row());
    await resolver.openIds('co', null, 10);
    const arg = prisma.documentRequest.findMany.mock.calls[0] as unknown as [
      { where: Record<string, unknown> },
    ];
    expect(arg[0].where).toMatchObject({
      companyId: 'co',
      closedAt: null,
      serviceCycle: { status: 'WAITING_DOCUMENTS' },
    });
  });
});

describe('DocumentRequestResolver stillOpen (S1)', () => {
  it('locks the open request row FOR SHARE and says whether it is open', async () => {
    const queries: string[] = [];
    const tx = {
      $queryRaw: jest.fn((strings: TemplateStringsArray) => {
        queries.push(strings.join('?'));
        return Promise.resolve(queries.length === 1 ? [{ id: 'q1' }] : []);
      }),
    };
    const { resolver } = build(null);
    expect(await resolver.stillOpen(tx as never, 'q1', 'co')).toBe(true);
    expect(await resolver.stillOpen(tx as never, 'q1', 'co')).toBe(false);
    expect(queries[0]).toContain('FOR SHARE');
    expect(queries[0]).toContain('"closedAt" IS NULL');
    expect(queries[0]).toContain('"companyId"');
  });
});

describe('DocumentRequestResolver checkContact', () => {
  it('passes a planned reminder and words it for the client', async () => {
    const out = await build(row()).resolver.checkContact(event(), CONTACT, NOW);
    expect(out.ok).toBe(true);
    if (out.ok && out.item.template === 'DOCUMENT_REQUEST') {
      expect(out.item.block).toEqual({
        service: 'VAT return filing',
        period: 'Jan\u2013Mar 2027',
        message: 'Bank statements',
        sendBy: '20 Feb 2027',
        askedOn: '3 Feb 2027',
      });
      expect(out.item.owner).toEqual({ id: 'sara', email: 'sara@firm.test' });
      expect(out.item.company).toBe('Vista LLC');
    }
  });

  it.each([
    ['a closed request', { closedAt: new Date() }, 'SUBJECT_CLOSED'],
    ['work that moved on', { workStatus: 'IN_PROGRESS' }, 'SUBJECT_CLOSED'],
    ['a paused service', { service: 'PAUSED' }, 'SUBJECT_CLOSED'],
    ['an inactive client', { account: 'CHURNED' }, 'SUBJECT_CLOSED'],
    ['an archived client', { archivedAt: new Date() }, 'RECORD_ARCHIVED'],
    ['a first email that did not go out', { emailedAt: null }, 'NO_DOCUMENT'],
  ])('refuses %s', async (_name, change, reason) => {
    const out = await build(row(change)).resolver.checkContact(
      event(),
      CONTACT,
      NOW,
    );
    expect(out).toEqual({ ok: false, reason });
  });

  it('refuses a reminder on the day the first email went out (B1)', async () => {
    const late = at('2027-02-08', '04:00');
    const out = await build(
      row({ emailStartedAt: late, emailedAt: at('2027-02-08', '04:00') }),
    ).resolver.checkContact(event(), CONTACT, NOW);
    expect(out).toEqual({ ok: false, reason: 'ALREADY_TODAY' });
    // Started but never recorded as sent: still no reminder, and none for an unsent request
    const started = await build(
      row({ emailStartedAt: late }),
    ).resolver.checkContact(event(), CONTACT, NOW);
    expect(started).toEqual({ ok: false, reason: 'ALREADY_TODAY' });
    const never = await build(
      row({ emailStartedAt: late, emailedAt: null }),
    ).resolver.checkContact(event(), CONTACT, NOW);
    expect(never).toEqual({ ok: false, reason: 'NO_DOCUMENT' });
  });

  it('says "we asked you" on the day the first email really went', async () => {
    const out = await build(
      row({ emailedAt: at('2027-02-04', '08:00') }),
    ).resolver.checkContact(event(), CONTACT, NOW);
    expect(out.ok && out.item.template === 'DOCUMENT_REQUEST').toBe(true);
    if (out.ok && out.item.template === 'DOCUMENT_REQUEST') {
      expect(out.item.block.askedOn).toBe('4 Feb 2027');
    }
  });

  it('refuses a request that is gone', async () => {
    expect(
      await build(null).resolver.checkContact(event(), CONTACT, NOW),
    ).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
  });

  it('refuses a moment that is no longer on the plan', async () => {
    const out = await build(row()).resolver.checkContact(
      event({ fireAt: at('2027-02-06', '09:00') }),
      CONTACT,
      NOW,
    );
    expect(out).toEqual({ ok: false, reason: 'STALE' });
  });

  it.each([
    ['a missing contact', null, ['ct1']],
    ['another company', { ...CONTACT, accountId: 'other' }, ['ct1']],
    ['an archived contact', { ...CONTACT, archived: true }, ['ct1']],
    ['no email', { ...CONTACT, email: null }, ['ct1']],
    ['a contact no longer asked', CONTACT, ['ct2']],
  ])('refuses %s as stale', async (_name, contact, ids) => {
    const out = await build(row(), ids).resolver.checkContact(
      event(),
      contact,
      NOW,
    );
    expect(out).toEqual({ ok: false, reason: 'STALE' });
  });

  it("refuses yesterday's moment as late", async () => {
    const out = await build(row()).resolver.checkContact(
      event(),
      CONTACT,
      at('2027-02-09', '09:01'),
    );
    expect(out).toEqual({ ok: false, reason: 'LATE' });
  });

  it('checks in the order of the plan: closed before stale before no document', async () => {
    const stale = event({ fireAt: at('2027-02-06', '09:00') });
    expect(
      await build(
        row({ closedAt: new Date(), emailedAt: null }),
      ).resolver.checkContact(stale, CONTACT, NOW),
    ).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
    expect(
      await build(row({ emailedAt: null })).resolver.checkContact(
        stale,
        CONTACT,
        NOW,
      ),
    ).toEqual({ ok: false, reason: 'STALE' });
  });

  it('never sends staff reminders', async () => {
    expect(await build(row()).resolver.check()).toEqual({
      ok: false,
      reason: 'STALE',
    });
  });

  it('renders the reminder with the template and reply-to of the person doing the work', async () => {
    const { resolver } = build(row());
    const out = await resolver.checkContact(event(), CONTACT, NOW);
    if (!out.ok) throw new Error('expected a pass');
    expect(resolver.renderForContact([out.item])).toMatchObject({
      template: 'DOCUMENT_REQUEST',
      replyTo: 'sara@firm.test',
    });
  });

  it('replies to the company when the person doing the work is inactive', async () => {
    const { resolver } = build(row({ assigneeActive: false }));
    const out = await resolver.checkContact(event(), CONTACT, NOW);
    if (!out.ok) throw new Error('expected a pass');
    expect(resolver.renderForContact([out.item]).replyTo).toBe(
      'info@vista.test',
    );
  });
});
