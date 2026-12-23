import { ConflictException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import { zonedToInstant } from '../common/company-time';
import type { AuthUser } from '../common/types/auth-user';
import type { PrismaService } from '../prisma/prisma.service';
import type { MailService } from '../mail/mail.service';
import { ClientEmailChannel } from './channels/client-email.channel';
import type { CreateReminderRuleDto } from './dto/reminder-rule-fields.dto';
import {
  MSG_CLIENT_SECOND,
  MSG_CLIENT_SECOND_DOCUMENTS,
  MSG_DOCUMENTS_ELSEWHERE,
  MSG_ROLE_UNSUPPORTED,
} from './reminder-rule-checks';
import { ReminderRulesService } from './reminder-rules.service';
import {
  desiredEvents,
  notificationKindFor,
  subjectIdOf,
  subjectLink,
  subjectWhere,
} from './reminder-plan';
import { ReminderRegistry } from './reminder.registry';
import type {
  ClientReminderMessage,
  ContactRecipient,
  DayRange,
  ReminderResolver,
  RuleSpec,
} from './reminder.types';

const USER = {
  id: 'u1',
  companyId: 'c1',
  isSuperAdmin: false,
  companyRole: { id: 'r', code: 'ADMIN', name: 'Admin', systemRole: null },
  permissions: { REMINDERS: { configure: true } },
} as unknown as AuthUser;

const documentRule = {
  id: 'r1',
  subject: 'DOCUMENT_REQUEST',
  version: 1,
  createdById: null,
  updatedAt: new Date('2026-12-23T00:00:00.000Z'),
  timing: 'DAYS_AT_TIME',
  offsetDays: null,
  sendTime: '09:00',
  minutesBefore: null,
  offsetDaysList: [3, 7, 14],
  channels: ['EMAIL'],
  recipientRoles: ['CLIENT_DOCUMENT_CONTACTS'],
  grouped: true,
  isActive: true,
  serviceIds: [],
};

function dto(
  extra: Partial<CreateReminderRuleDto> = {},
): CreateReminderRuleDto {
  return {
    subject: 'DOCUMENT_REQUEST',
    timing: 'DAYS_AT_TIME',
    offsetDaysList: [1, 5],
    sendTime: '09:00',
    channels: ['EMAIL'],
    recipientRoles: ['CLIENT_DOCUMENT_CONTACTS'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

function build(rules: unknown[], createError: Error | null = null) {
  const tx = {
    $executeRaw: () => Promise.resolve(0),
    reminderRule: {
      findMany: () => Promise.resolve(rules),
      create: () =>
        createError === null
          ? Promise.resolve({ ...documentRule, id: 'new' })
          : Promise.reject(createError),
    },
    reminderEvent: { deleteMany: () => Promise.resolve({ count: 0 }) },
  };
  const prisma = {
    $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as PrismaService;
  const registry = new ReminderRegistry();
  registry.register({
    subject: 'DOCUMENT_REQUEST',
    recipientRoles: [],
    hasOwnTime: false,
    minOffsetDays: 1,
    timings: ['DAYS_AT_TIME', 'DAILY'],
    clientRole: 'CLIENT_DOCUMENT_CONTACTS',
    dayRange: (kind: 'STAFF' | 'CLIENT'): DayRange | null =>
      kind === 'CLIENT' ? { min: 1, max: 30 } : null,
    dayMessage: () => 'Choose 1 to 30 days after asking',
  } as unknown as ReminderResolver);
  registry.register({
    subject: 'PAYMENT_DUE',
    recipientRoles: ['OWNER', 'ADMINS'],
    hasOwnTime: false,
    timings: ['DAYS_AT_TIME', 'DAILY'],
    clientRole: 'CLIENT_BILLING_CONTACTS',
    dayRange: (kind: 'STAFF' | 'CLIENT'): DayRange =>
      kind === 'STAFF' ? { min: -30, max: 0 } : { min: 0, max: 30 },
  } as unknown as ReminderResolver);
  return new ReminderRulesService(
    prisma,
    { record: () => Promise.resolve() } as unknown as AuditService,
    registry,
  );
}

describe('the documents schedule', () => {
  it('is allowed as the first one', async () => {
    await expect(build([]).create(USER, dto())).resolves.toBeDefined();
  });

  it('refuses a second one with 409 in its own words', async () => {
    await expect(build([documentRule]).create(USER, dto())).rejects.toThrow(
      new ConflictException(MSG_CLIENT_SECOND_DOCUMENTS),
    );
    expect(MSG_CLIENT_SECOND_DOCUMENTS).toBe(
      'The client already has a documents reminder schedule. Change that one instead',
    );
  });

  it('refuses a second one when the unique index trips', async () => {
    const violation = Object.assign(new Error('unique'), { code: 'P2002' });
    await expect(build([], violation).create(USER, dto())).rejects.toThrow(
      new ConflictException(MSG_CLIENT_SECOND_DOCUMENTS),
    );
  });

  it('lets the payment schedule and the documents schedule both exist', async () => {
    const payment = {
      ...documentRule,
      id: 'p1',
      subject: 'PAYMENT_DUE',
      recipientRoles: ['CLIENT_BILLING_CONTACTS'],
    };
    // Rules are read per subject, so the payment rule is not among the documents ones.
    await expect(build([]).create(USER, dto())).resolves.toBeDefined();
    await expect(
      build([payment]).create(
        USER,
        dto({
          subject: 'PAYMENT_DUE',
          recipientRoles: ['CLIENT_BILLING_CONTACTS'],
          offsetDaysList: [0, 2],
        }),
      ),
    ).rejects.toThrow(new ConflictException(MSG_CLIENT_SECOND));
  });

  it.each([
    [
      'a staff role',
      { recipientRoles: ['ADMINS' as const] },
      MSG_DOCUMENTS_ELSEWHERE,
    ],
    [
      'a staff role next to the client role',
      {
        recipientRoles: [
          'ADMINS' as const,
          'CLIENT_DOCUMENT_CONTACTS' as const,
        ],
      },
      MSG_DOCUMENTS_ELSEWHERE,
    ],
    [
      'the billing client role',
      { recipientRoles: ['CLIENT_BILLING_CONTACTS' as const] },
      MSG_ROLE_UNSUPPORTED,
    ],
    ['day 0', { offsetDaysList: [0, 3] }, 'Choose 1 to 30 days after asking'],
    ['day 31', { offsetDaysList: [31] }, 'Choose 1 to 30 days after asking'],
    [
      'an app message',
      { channels: ['IN_APP' as const] },
      'Clients are reminded by email only',
    ],
    [
      'one message per day off',
      { grouped: false },
      'Clients always get one email per day',
    ],
  ])('refuses %s', async (_name, extra, message) => {
    await expect(build([]).create(USER, dto(extra))).rejects.toMatchObject({
      response: { message },
    });
  });

  it('refuses the documents role on a payment reminder', async () => {
    await expect(
      build([]).create(
        USER,
        dto({ subject: 'PAYMENT_DUE', offsetDaysList: [0, 2] }),
      ),
    ).rejects.toMatchObject({ response: { message: MSG_ROLE_UNSUPPORTED } });
  });

  it('allows every working day from a chosen day', async () => {
    await expect(
      build([]).create(
        USER,
        dto({ timing: 'DAILY', offsetDays: 2, offsetDaysList: undefined }),
      ),
    ).resolves.toBeDefined();
  });
});

describe('document requests in the engine', () => {
  it('links, finds and names events by the request', () => {
    expect(subjectLink('DOCUMENT_REQUEST', 'q1')).toEqual({
      documentRequestId: 'q1',
    });
    expect(subjectWhere('DOCUMENT_REQUEST', 'q1')).toEqual({
      subject: 'DOCUMENT_REQUEST',
      documentRequestId: 'q1',
    });
    expect(
      subjectIdOf('DOCUMENT_REQUEST', {
        followUpId: null,
        quotationId: null,
        billingCycleId: 'cy',
        documentRequestId: 'q1',
      }),
    ).toBe('q1');
    expect(notificationKindFor('DOCUMENT_REQUEST')).toBe('DOCUMENT_REQUEST');
  });

  const ZONE = 'Asia/Dubai';
  const at = (d: string, t: string): Date => {
    const i = zonedToInstant(d, t, ZONE);
    if (i === null) throw new Error('bad');
    return i;
  };
  const rule: RuleSpec = {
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
  };

  it('plans 3, 7 and 14 days after asking per contact, moving days off, grouped across requests', () => {
    // Asked Wed 3 Feb 2027; days off Sat and Sun: day 3 (Sat) moves to Mon 8 Feb.
    const make = (id: string) =>
      desiredEvents({
        subject: 'DOCUMENT_REQUEST',
        subjectId: id,
        facts: {
          companyId: 'co',
          timeZone: ZONE,
          dueAt: at('2027-02-03', '00:00'),
          hasTime: false,
          recipients: { CLIENT_DOCUMENT_CONTACTS: ['ct1'] },
        },
        rules: [rule],
        daysOff: [6, 7],
        now: at('2027-02-03', '10:00'),
        dayRange: (kind) => (kind === 'CLIENT' ? { min: 1, max: 30 } : null),
        groupFamily: 'DOCUMENT_REQUEST',
      });
    const one = make('q1');
    expect(one.map((e) => e.fireAt.toISOString())).toEqual([
      at('2027-02-08', '09:00').toISOString(),
      at('2027-02-10', '09:00').toISOString(),
      at('2027-02-17', '09:00').toISOString(),
    ]);
    expect(
      one.every((e) => e.contactId === 'ct1' && e.recipientId === null),
    ).toBe(true);
    // Two requests of one client share a group per moment: one email per contact.
    expect(make('q2')[0]?.groupKey).toBe(one[0]?.groupKey);
  });

  it('plans nothing for a closed request (no facts)', () => {
    expect(
      desiredEvents({
        subject: 'DOCUMENT_REQUEST',
        subjectId: 'q1',
        facts: null,
        rules: [rule],
        daysOff: [],
        now: new Date(),
      }),
    ).toEqual([]);
  });
});

describe('ClientEmailChannel', () => {
  const contact: ContactRecipient = {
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

  it('prints a document message with the documents template', async () => {
    const send = jest.fn(() => Promise.resolve());
    const channel = new ClientEmailChannel({ send } as unknown as MailService);
    const message: ClientReminderMessage = {
      template: 'DOCUMENT_REQUEST',
      company: 'Vista LLC',
      replyTo: 'sara@f.test',
      blocks: [
        {
          service: 'VAT return filing',
          period: 'Jan-Mar 2027',
          message: 'Bank statements',
          sendBy: null,
          askedOn: '3 Feb 2027',
        },
      ],
    };
    await channel.send(message, contact);
    const sent = (
      send.mock.calls[0] as unknown as [
        { to: string; subject: string; replyTo: string },
      ]
    )[0];
    expect(sent.to).toBe('omar@client.test');
    expect(sent.subject).toBe(
      'Reminder: documents needed for your VAT return filing (Jan-Mar 2027)',
    );
    expect(sent.replyTo).toBe('sara@f.test');
  });

  it('prints a payment message with the payment template', async () => {
    const send = jest.fn(() => Promise.resolve());
    const channel = new ClientEmailChannel({ send } as unknown as MailService);
    await channel.send(
      {
        template: 'PAYMENT_REMINDER',
        company: 'Vista LLC',
        replyTo: null,
        blocks: [
          {
            kind: 'DUE',
            proformaNumber: 'PF-1',
            period: 'p',
            dueDate: 'd',
            amount: 'AED 1',
            total: null,
            link: 'https://x.test',
            canPay: false,
            bank: null,
          },
        ],
      },
      contact,
    );
    const sent = (send.mock.calls[0] as unknown as [{ subject: string }])[0];
    expect(sent.subject).toBe('Payment due today: proforma PF-1');
  });
});
