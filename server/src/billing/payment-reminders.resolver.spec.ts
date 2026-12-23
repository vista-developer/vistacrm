import { Prisma } from '../generated/prisma/client';
import { zonedToInstant } from '../common/company-time';
import type {
  ContactRecipient,
  EventRef,
  RuleSpec,
} from '../reminders/reminder.types';
import type { Recipient } from '../users/users.types';
import type { PeriodDocument } from '../sales-documents/period-document.registry';
import { PaymentDueResolver } from './payment-reminders.resolver';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));
let allowed = true;
jest.mock('../common/authorization/has-permission', () => ({
  hasPermission: () => allowed,
}));
jest.mock('../common/authorization/owner-scope', () => ({
  ...jest.requireActual<object>('../common/authorization/owner-scope'),
  isInScope: () => allowed,
}));

const ZONE = 'Asia/Dubai';
const at = (d: string, t: string): Date => {
  const i = zonedToInstant(d, t, ZONE);
  if (i === null) throw new Error('bad date');
  return i;
};
const TODAY = at('2027-01-12', '09:00');

function rule(extra: Partial<RuleSpec> = {}): RuleSpec {
  return {
    id: 'r1',
    version: 1,
    timing: 'DAYS_AT_TIME',
    offsetDays: null,
    sendTime: '09:00',
    minutesBefore: null,
    offsetDaysList: [0],
    channels: ['EMAIL'],
    recipientRoles: ['OWNER'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

function event(extra: Partial<EventRef> = {}): EventRef {
  return {
    id: 'e1',
    companyId: 'co',
    subject: 'PAYMENT_DUE',
    subjectId: 'cy1',
    rule: rule(),
    recipientId: 'owner',
    channel: 'EMAIL',
    fireAt: TODAY,
    ...extra,
  };
}

type Overrides = {
  status?: string;
  paid?: string;
  engagement?: string;
  archivedAt?: Date | null;
  dueDate?: Date;
};

function row(o: Overrides = {}): unknown {
  return {
    id: 'cy1',
    companyId: 'co',
    sequence: 2,
    periodStart: new Date('2027-01-01T00:00:00Z'),
    periodEnd: new Date('2027-01-31T00:00:00Z'),
    dueDate: o.dueDate ?? new Date('2027-01-12T00:00:00Z'),
    currency: 'AED',
    amount: new Prisma.Decimal('100.00'),
    paidAmount: new Prisma.Decimal(o.paid ?? '0.00'),
    status: o.status ?? 'UNPAID',
    company: { timezone: ZONE },
    engagement: {
      status: o.engagement ?? 'ACTIVE',
      accountId: 'acc',
      billingInterval: 'MONTHLY',
      deal: {
        ownerId: 'owner',
        archivedAt: o.archivedAt ?? null,
        account: { name: 'Acme' },
        owner: {
          name: 'Sam',
          email: 'sam@x.test',
          isActive: true,
          reportingManagerId: 'mgr',
        },
      },
    },
  };
}

function doc(extra: Partial<PeriodDocument> = {}): PeriodDocument {
  return {
    billingCycleId: 'cy1',
    proformaId: 'p1',
    number: 'PF-1',
    dueOn: '2027-01-12',
    sentAt: at('2027-01-05', '10:00'),
    linkUrl: 'https://x.test/p/t',
    payOnline: true,
    processing: false,
    contactCount: 1,
    bank: null,
    automatic: false,
    ...extra,
  };
}

function build(
  r: unknown,
  document: PeriodDocument | null,
  contactIds: string[] = ['c1'],
): PaymentDueResolver {
  const prisma = {
    billingCycle: {
      findFirst: jest.fn(() => Promise.resolve(r)),
    },
  };
  const settings = {
    followUpPlan: () => Promise.resolve({ daysOff: [6, 7] }),
    companyProfile: () =>
      Promise.resolve({ legalName: 'Firm LLC', email: 'office@firm.test' }),
  };
  const users = { billingAdminIds: () => Promise.resolve(['admin']) };
  const contacts = { reminderContactIds: () => Promise.resolve(contactIds) };
  const documents = {
    forPeriods: () =>
      Promise.resolve(new Map(document === null ? [] : [['cy1', document]])),
  };
  return new PaymentDueResolver(
    prisma as never,
    settings as never,
    users as never,
    contacts as never,
    documents as never,
    { register: () => undefined } as never,
  );
}

const staff = (id: string): Recipient =>
  ({ id, access: {} }) as unknown as Recipient;

const contact: ContactRecipient = {
  id: 'c1',
  companyId: 'co',
  accountId: 'acc',
  name: 'Lee',
  email: 'lee@client.test',
  isBillingContact: true,
  isDocumentsContact: false,
  isPrimary: false,
  archived: false,
};

const clientEvent = (): EventRef =>
  event({
    recipientId: null,
    contactId: 'c1',
    rule: rule({ recipientRoles: ['CLIENT_BILLING_CONTACTS'] }),
  });

describe('PaymentDueResolver checks', () => {
  beforeEach(() => {
    allowed = true;
  });

  it('reminds the owner of an unpaid period', async () => {
    const out = await build(row(), doc()).check(event(), staff('owner'), TODAY);
    expect(out.ok).toBe(true);
  });

  it.each([
    ['paid', { status: 'PAID' }],
    ['waived', { status: 'WAIVED' }],
    ['paused engagement', { engagement: 'PAUSED' }],
    ['ended engagement', { engagement: 'ENDED' }],
    ['fully paid amount', { paid: '100.00' }],
  ])('stops for a %s period', async (_n, o) => {
    const out = await build(row(o), doc()).check(
      event(),
      staff('owner'),
      TODAY,
    );
    expect(out).toEqual({ ok: false, reason: 'SUBJECT_CLOSED' });
  });

  it('stops for an archived deal', async () => {
    const out = await build(row({ archivedAt: new Date() }), doc()).check(
      event(),
      staff('owner'),
      TODAY,
    );
    expect(out).toEqual({ ok: false, reason: 'RECORD_ARCHIVED' });
  });

  it('stops while a card payment is processing', async () => {
    const out = await build(row(), doc({ processing: true })).check(
      event(),
      staff('owner'),
      TODAY,
    );
    expect(out).toEqual({ ok: false, reason: 'PAYMENT_PROCESSING' });
  });

  it('continues with the outstanding amount when part paid', async () => {
    const out = await build(
      row({ paid: '60.00', status: 'PARTIAL' }),
      doc(),
    ).check(event(), staff('owner'), TODAY);
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.item.line).toContain('40');
  });

  it('treats a day no longer in the schedule as stale', async () => {
    const out = await build(row(), doc()).check(
      event({ rule: rule({ offsetDaysList: [3] }) }),
      staff('owner'),
      TODAY,
    );
    expect(out).toEqual({ ok: false, reason: 'STALE' });
  });

  it('treats a user who is no longer a recipient as stale', async () => {
    const out = await build(row(), doc()).check(event(), staff('other'), TODAY);
    expect(out).toEqual({ ok: false, reason: 'STALE' });
  });

  it('refuses a recipient without access', async () => {
    allowed = false;
    const out = await build(row(), doc()).check(event(), staff('owner'), TODAY);
    expect(out).toEqual({ ok: false, reason: 'NO_ACCESS' });
  });

  it('is late when the event is from an earlier day', async () => {
    const out = await build(row(), doc()).check(
      event(),
      staff('owner'),
      at('2027-01-13', '09:00'),
    );
    expect(out).toEqual({ ok: false, reason: 'LATE' });
  });

  it('still reminds staff when no proforma was sent', async () => {
    const out = await build(row(), null).check(event(), staff('owner'), TODAY);
    expect(out.ok).toBe(true);
  });

  it('uses the later proforma due date', async () => {
    const out = await build(row(), doc({ dueOn: '2027-01-20' })).check(
      event(),
      staff('owner'),
      TODAY,
    );
    expect(out).toEqual({ ok: false, reason: 'STALE' });
  });
});

describe('PaymentDueResolver client checks', () => {
  it('sends to a billing contact with a proforma sent on an earlier day', async () => {
    const out = await build(row(), doc()).checkContact(
      clientEvent(),
      contact,
      TODAY,
    );
    expect(out.ok).toBe(true);
  });

  it('has no document when no proforma was sent', async () => {
    const out = await build(row(), null).checkContact(
      clientEvent(),
      contact,
      TODAY,
    );
    expect(out).toEqual({ ok: false, reason: 'NO_DOCUMENT' });
  });

  it('has no document when the proforma was sent on the fire day', async () => {
    const out = await build(
      row(),
      doc({ sentAt: at('2027-01-12', '08:00') }),
    ).checkContact(clientEvent(), contact, TODAY);
    expect(out).toEqual({ ok: false, reason: 'NO_DOCUMENT' });
  });

  it('is stale when the contact is no longer a reminded contact', async () => {
    const out = await build(row(), doc(), []).checkContact(
      clientEvent(),
      contact,
      TODAY,
    );
    expect(out).toEqual({ ok: false, reason: 'STALE' });
  });

  it('is stale for an archived contact or one without an address', async () => {
    const r = build(row(), doc());
    expect(
      await r.checkContact(
        clientEvent(),
        { ...contact, archived: true },
        TODAY,
      ),
    ).toEqual({ ok: false, reason: 'STALE' });
    expect(
      await r.checkContact(clientEvent(), { ...contact, email: null }, TODAY),
    ).toEqual({ ok: false, reason: 'STALE' });
  });

  it('stops for a processing payment', async () => {
    const out = await build(row(), doc({ processing: true })).checkContact(
      clientEvent(),
      contact,
      TODAY,
    );
    expect(out).toEqual({ ok: false, reason: 'PAYMENT_PROCESSING' });
  });
});
