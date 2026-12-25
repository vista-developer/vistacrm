import type { AuthUser } from '../common/types/auth-user';
import {
  DocumentRequestsService,
  MSG_ALREADY_SENT,
  MSG_EMAILED_TODAY,
  MSG_MAIL_OFF,
  MSG_NO_OPEN,
  MSG_NOBODY,
  MSG_NOT_ACTIVE,
  MSG_REOPEN,
} from './document-requests.service';
import { closeOpenRequest } from './document-request-close';

jest.mock('../contacts/contacts.service', () => ({
  ContactsService: class ContactsService {},
}));
jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));
let canEdit = true;
jest.mock('../common/authorization/has-permission', () => ({
  hasPermission: () => canEdit,
}));

const ZONE = 'Asia/Dubai';
const USER = {
  id: 'u1',
  companyId: 'co',
  company: { timezone: ZONE },
} as unknown as AuthUser;

type Work = {
  status: string;
  service: string;
  account: string;
  archived: boolean;
};

const work = (o: Partial<Work> = {}): unknown => ({
  id: 'w1',
  accountId: 'acc',
  status: o.status ?? 'IN_PROGRESS',
  updatedAt: new Date('2027-02-01T00:00:00Z'),
  clientService: { status: o.service ?? 'ACTIVE' },
  account: {
    status: o.account ?? 'ACTIVE',
    archivedAt: o.archived === true ? new Date() : null,
  },
});

type Setup = {
  work?: Partial<Work>;
  recipients?: string[];
  open?: { emailStartedAt: Date | null; emailedAt: Date | null } | null;
  startedToday?: boolean;
  eventsToday?: boolean;
  mail?: boolean;
  sendError?: Error;
  request?: unknown;
  startedCount?: number;
};

function build(o: Setup = {}) {
  const updates: { data: Record<string, unknown> }[] = [];
  const created: Record<string, unknown>[] = [];
  const audits: { action: string; after?: unknown }[] = [];
  const closes: Record<string, unknown>[] = [];
  const tx = {
    documentRequest: {
      findMany: jest.fn(() =>
        Promise.resolve(
          o.startedToday === true
            ? [{ id: 'q0', emailStartedAt: new Date() }]
            : [{ id: 'q0', emailStartedAt: null }],
        ),
      ),
      findFirst: jest.fn(() =>
        Promise.resolve(
          o.open === undefined
            ? { id: 'q9' }
            : o.open === null
              ? null
              : { id: 'q9', ...o.open },
        ),
      ),
      updateMany: jest.fn((args: { data: Record<string, unknown> }) => {
        closes.push(args.data);
        return Promise.resolve({ count: 1 });
      }),
      create: jest.fn((args: { data: Record<string, unknown> }) => {
        created.push(args.data);
        return Promise.resolve({ id: 'q-new' });
      }),
    },
    serviceCycle: {
      updateMany: jest.fn((args: { data: Record<string, unknown> }) => {
        updates.push(args);
        return Promise.resolve({ count: 1 });
      }),
    },
  };
  const cycles = {
    requireVersion: (v: string | undefined) => v ?? '',
    write: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
    lockWork: jest.fn(() => Promise.resolve(work(o.work))),
    get: jest.fn(() => Promise.resolve({ id: 'w1' })),
  };
  const contacts = {
    documentContactIds: jest.fn(() => Promise.resolve(o.recipients ?? ['ct1'])),
    emailsFor: jest.fn((_c: string, _a: string, ids: string[]) =>
      Promise.resolve(
        ids.map((id) => ({
          id,
          name: `Name ${id}`,
          email: `${id}@client.test`,
        })),
      ),
    ),
  };
  const sent: { to: string; replyTo?: string; text: string }[] = [];
  const mail = {
    isConfigured: () => o.mail ?? true,
    send: jest.fn((message: { to: string; replyTo?: string; text: string }) => {
      if (o.sendError !== undefined) return Promise.reject(o.sendError);
      sent.push(message);
      return Promise.resolve();
    }),
  };
  const prismaUpdates: {
    where: Record<string, unknown>;
    data: Record<string, unknown>;
  }[] = [];
  const prisma = {
    serviceCycle: {
      findFirst: jest.fn(() => Promise.resolve({ accountId: 'acc' })),
    },
    documentRequest: {
      findFirst: jest.fn((args?: unknown) => {
        void args;
        return Promise.resolve(
          o.request ?? {
            accountId: 'acc',
            message: 'Bank statements',
            sendBy: null,
            requestedBy: {
              id: 'u1',
              name: 'Sara',
              email: 'sara@f.test',
              isActive: true,
            },
            serviceCycle: {
              periodStart: new Date('2027-01-01T00:00:00Z'),
              periodEnd: new Date('2027-03-31T00:00:00Z'),
              service: { name: 'VAT' },
              assignee: { email: 'omar@f.test', isActive: true },
            },
          },
        );
      }),
      updateMany: jest.fn(
        (args: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          prismaUpdates.push(args);
          return Promise.resolve({
            count:
              'emailStartedAt' in args.where &&
              args.data.emailStartedAt instanceof Date
                ? (o.startedCount ?? 1)
                : 1,
          });
        },
      ),
    },
  };
  const audit = {
    record: (
      _tx: unknown,
      _user: unknown,
      rows: { action: string; after?: unknown }[],
    ) => {
      audits.push(...rows);
      return Promise.resolve();
    },
  };
  const settings = {
    companyProfile: () =>
      Promise.resolve({ legalName: 'Vista LLC', email: 'info@vista.test' }),
  };
  const history = {
    clientEmailedBetween: jest.fn(
      (
        _company: string,
        _ids: string[],
        _from: Date,
        _to: Date,
        passed?: unknown,
      ) => {
        void passed;
        return Promise.resolve(o.eventsToday === true);
      },
    ),
  };
  const service = new DocumentRequestsService(
    prisma as never,
    audit as never,
    cycles as never,
    contacts as never,
    mail as never,
    settings as never,
    history as never,
    { signatureOf: () => Promise.resolve(null) } as never,
  );
  return {
    service,
    tx,
    cycles,
    contacts,
    mail,
    sent,
    prismaUpdates,
    created,
    audits,
    updates,
    history,
    closes,
    prisma,
  };
}

const dto = { message: 'Bank statements' };
const msg = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: Error) => e.message,
  );

describe('DocumentRequestsService.ask refusals', () => {
  beforeEach(() => {
    canEdit = true;
  });

  it('refuses without edit (403) before anything is read', async () => {
    canEdit = false;
    const b = build();
    await expect(b.service.ask(USER, 'w1', dto, 'v')).rejects.toMatchObject({
      status: 403,
    });
    expect(b.cycles.lockWork).not.toHaveBeenCalled();
  });

  it.each([
    ['Done work', { work: { status: 'DONE' } }, MSG_REOPEN],
    ['Skipped work', { work: { status: 'SKIPPED' } }, MSG_REOPEN],
    ['a paused service', { work: { service: 'PAUSED' } }, MSG_NOT_ACTIVE],
    ['an ended service', { work: { service: 'ENDED' } }, MSG_NOT_ACTIVE],
    [
      'a client that is not active',
      { work: { account: 'CHURNED' } },
      MSG_NOT_ACTIVE,
    ],
    ['an archived client', { work: { archived: true } }, MSG_NOT_ACTIVE],
    ['nobody to email', { recipients: [] }, MSG_NOBODY],
    [
      'a first email already started today',
      { startedToday: true },
      MSG_EMAILED_TODAY,
    ],
    ['a reminder already sent today', { eventsToday: true }, MSG_EMAILED_TODAY],
  ])('refuses %s with 409', async (_name, setup, message) => {
    const b = build(setup);
    expect(await msg(b.service.ask(USER, 'w1', dto, 'v'))).toBe(message);
    expect(b.tx.documentRequest.create).not.toHaveBeenCalled();
    expect(b.mail.send).not.toHaveBeenCalled();
  });

  it('refuses in the order of the plan: Done before not active before nobody', async () => {
    const b = build({
      work: { status: 'DONE', service: 'PAUSED' },
      recipients: [],
    });
    expect(await msg(b.service.ask(USER, 'w1', dto, 'v'))).toBe(MSG_REOPEN);
    const c = build({ work: { service: 'PAUSED' }, recipients: [] });
    expect(await msg(c.service.ask(USER, 'w1', dto, 'v'))).toBe(MSG_NOT_ACTIVE);
  });

  it('refuses a send-by date in the past or over a year ahead', async () => {
    const b = build();
    await expect(
      b.service.ask(USER, 'w1', { message: 'x', sendBy: '2001-01-01' }, 'v'),
    ).rejects.toMatchObject({
      response: {
        fieldErrors: {
          sendBy: ['Choose a date from today up to a year ahead'],
        },
      },
    });
    await expect(
      b.service.ask(USER, 'w1', { message: 'x', sendBy: '2999-01-01' }, 'v'),
    ).rejects.toBeDefined();
  });
});

describe('DocumentRequestsService.ask', () => {
  beforeEach(() => {
    canEdit = true;
  });

  it('moves the work to Waiting for documents, replaces an open request and audits, in one transaction', async () => {
    const b = build({ work: { status: 'IN_PROGRESS' } });
    await b.service.ask(
      USER,
      'w1',
      { message: 'Bank statements', sendBy: null },
      'v',
    );
    // the old open request is closed as REPLACED, the new one made for the right contacts
    expect(b.closes[0]).toMatchObject({
      closeReason: 'REPLACED',
      closedById: 'u1',
    });
    expect(b.created[0]).toMatchObject({
      companyId: 'co',
      serviceCycleId: 'w1',
      accountId: 'acc',
      requestedById: 'u1',
      contactCount: 1,
    });
    expect(b.updates[0]).toMatchObject({
      data: { status: 'WAITING_DOCUMENTS' },
    });
    expect(b.audits.map((a) => a.action)).toEqual([
      'servicecycle.status_changed',
      'servicecycle.documents_requested',
    ]);
    expect(JSON.stringify(b.audits)).not.toContain('Bank statements');
    expect(JSON.stringify(b.audits)).not.toContain('client.test');
  });

  it('does not move work that already waits, and writes only the request audit row', async () => {
    const b = build({ work: { status: 'WAITING_DOCUMENTS' } });
    await b.service.ask(USER, 'w1', dto, 'v');
    expect(b.updates[0]?.data).not.toHaveProperty('status');
    expect(b.audits.map((a) => a.action)).toEqual([
      'servicecycle.documents_requested',
    ]);
  });

  it('sends one email to every documents contact, replies to the asker, nothing attached', async () => {
    const b = build({ recipients: ['ct1', 'ct2'] });
    await b.service.ask(USER, 'w1', dto, 'v');
    expect(b.sent).toHaveLength(1);
    expect(b.sent[0]?.to).toBe('ct1@client.test, ct2@client.test');
    expect(b.sent[0]?.replyTo).toBe('sara@f.test');
    expect(b.sent[0]?.text.startsWith('Hello,')).toBe(true);
    expect(b.mail.send.mock.calls[0]?.[0]).not.toHaveProperty('attachments');
  });

  it('commits emailStartedAt before the mail server is spoken to, then records the send', async () => {
    const b = build();
    const order: string[] = [];
    b.mail.send.mockImplementation(() => {
      order.push('send');
      return Promise.resolve();
    });
    const original = b.prismaUpdates.push.bind(b.prismaUpdates);
    b.prismaUpdates.push = (...items): number => {
      order.push(
        items[0]?.data.emailStartedAt instanceof Date
          ? 'started'
          : items[0]?.data.emailedAt instanceof Date
            ? 'emailed'
            : 'other',
      );
      return original(...items);
    };
    await b.service.ask(USER, 'w1', dto, 'v');
    expect(order).toEqual(['started', 'send', 'emailed']);
  });
});

describe('the first email outcomes (plan 25, 5.13)', () => {
  const run = async (o: Setup) => {
    const b = build(o);
    const outcome = await b.service.sendFirst('co', 'q1');
    return { b, outcome };
  };

  it('saves the request when email is not set up and sends nothing', async () => {
    const { b, outcome } = await run({ mail: false });
    expect(outcome).toBe('MAIL_OFF');
    expect(b.mail.send).not.toHaveBeenCalled();
    expect(b.prismaUpdates[0]?.data).toEqual({ emailError: 'MAIL_OFF' });
  });

  it('notes NOT_SENT when nobody can be emailed any more', async () => {
    const { b, outcome } = await run({ recipients: [] });
    expect(outcome).toBe('NO_CONTACTS');
    expect(b.prismaUpdates[0]?.data).toEqual({ emailError: 'NO_CONTACTS' });
  });

  it('clears the mark when nothing was handed over, so it may be sent again', async () => {
    const { b, outcome } = await run({
      sendError: Object.assign(new Error('down'), { code: 'ECONNREFUSED' }),
    });
    expect(outcome).toBe('NOT_SENT');
    expect(b.prismaUpdates.at(-1)?.data).toEqual({
      emailStartedAt: null,
      emailError: 'NOT_SENT',
    });
  });

  it('keeps the mark after a refusal', async () => {
    const { b, outcome } = await run({
      sendError: Object.assign(new Error('no'), { permanent: true }),
    });
    expect(outcome).toBe('REFUSED');
    expect(b.prismaUpdates.at(-1)?.data).toEqual({ emailError: 'REFUSED' });
  });

  it('never resends when the outcome is unknown', async () => {
    const { b, outcome } = await run({ sendError: new Error('closed') });
    expect(outcome).toBe('MAIL_UNKNOWN');
    expect(b.prismaUpdates.at(-1)?.data).toEqual({
      emailError: 'MAIL_UNKNOWN',
    });
    expect(b.mail.send).toHaveBeenCalledTimes(1);
  });

  it('stops when someone else already started the send', async () => {
    const { b, outcome } = await run({ startedCount: 0 });
    expect(outcome).toBe('BUSY');
    expect(b.mail.send).not.toHaveBeenCalled();
  });

  it('never throws when the database fails', async () => {
    const b = build();
    (b.contacts.documentContactIds as jest.Mock).mockRejectedValue(
      new Error('db'),
    );
    await expect(b.service.sendFirst('co', 'q1')).resolves.toBe('ERROR');
  });
});

describe('the first email only goes for live work (B2)', () => {
  it('asks the database for waiting work, an active service and an active client', async () => {
    const b = build();
    await b.service.sendFirst('co', 'q1');
    const args = b.prisma.documentRequest.findFirst.mock.calls[0]?.[0] as {
      where: Record<string, unknown>;
    };
    expect(args.where).toMatchObject({
      companyId: 'co',
      closedAt: null,
      account: { status: 'ACTIVE', archivedAt: null },
      serviceCycle: {
        status: 'WAITING_DOCUMENTS',
        clientService: { status: 'ACTIVE' },
      },
    });
  });

  it('sends nothing and stays quiet when no such request is found', async () => {
    const b = build();
    b.prisma.documentRequest.findFirst.mockResolvedValueOnce(null as never);
    await expect(b.service.sendFirst('co', 'q1')).resolves.toBe('BUSY');
    expect(b.mail.send).not.toHaveBeenCalled();
    expect(b.prismaUpdates).toHaveLength(0);
  });
});

describe('ask reads the recipients before it locks the work (S2)', () => {
  it('looks the client up first and asks the reminder history inside the transaction', async () => {
    const b = build();
    const order: string[] = [];
    b.prisma.serviceCycle.findFirst.mockImplementation(() => {
      order.push('read');
      return Promise.resolve({ accountId: 'acc' });
    });
    b.cycles.lockWork.mockImplementation(() => {
      order.push('lock');
      return Promise.resolve(work({}));
    });
    await b.service.ask(USER, 'w1', dto, 'v');
    expect(order.slice(0, 2)).toEqual(['read', 'lock']);
    expect(b.history.clientEmailedBetween.mock.calls[0]?.[4]).toBe(b.tx);
  });
});

describe('send again and stop', () => {
  it('sends again only while the first email was neither started nor sent', async () => {
    const ok = build({
      open: { emailStartedAt: null, emailedAt: null },
      work: { status: 'WAITING_DOCUMENTS' },
    });
    await ok.service.sendAgain(USER, 'w1', 'v');
    expect(ok.mail.send).toHaveBeenCalledTimes(1);
    for (const open of [
      { emailStartedAt: new Date(), emailedAt: null },
      { emailStartedAt: new Date(), emailedAt: new Date() },
    ]) {
      expect(
        await msg(
          build({
            open,
            work: { status: 'WAITING_DOCUMENTS' },
          }).service.sendAgain(USER, 'w1', 'v'),
        ),
      ).toBe(MSG_ALREADY_SENT);
    }
  });

  it('refuses with no open request, mail off, or an email today', async () => {
    const unsent = { emailStartedAt: null, emailedAt: null };
    expect(
      await msg(build({ open: null }).service.sendAgain(USER, 'w1', 'v')),
    ).toBe(MSG_NO_OPEN);
    expect(
      await msg(
        build({
          open: unsent,
          mail: false,
          work: { status: 'WAITING_DOCUMENTS' },
        }).service.sendAgain(USER, 'w1', 'v'),
      ),
    ).toBe(MSG_MAIL_OFF);
    expect(
      await msg(
        build({
          open: unsent,
          eventsToday: true,
          work: { status: 'WAITING_DOCUMENTS' },
        }).service.sendAgain(USER, 'w1', 'v'),
      ),
    ).toBe(MSG_EMAILED_TODAY);
  });

  it.each([
    ['work that moved on', { status: 'IN_PROGRESS' }],
    ['a paused service', { status: 'WAITING_DOCUMENTS', service: 'PAUSED' }],
    [
      'a client that is not active',
      { status: 'WAITING_DOCUMENTS', account: 'CHURNED' },
    ],
    ['an archived client', { status: 'WAITING_DOCUMENTS', archived: true }],
  ])('refuses to send again for %s (409), nothing sent', async (_n, w) => {
    const b = build({
      open: { emailStartedAt: null, emailedAt: null },
      work: w,
    });
    expect(await msg(b.service.sendAgain(USER, 'w1', 'v'))).toBe(
      MSG_NOT_ACTIVE,
    );
    expect(b.mail.send).not.toHaveBeenCalled();
  });

  it('stops by closing the request as STOPPED and audits the id only', async () => {
    const b = build();
    await b.service.stop(USER, 'w1', 'v');
    expect(b.closes[0]).toMatchObject({
      closeReason: 'STOPPED',
      closedById: 'u1',
    });
    expect(b.audits).toEqual([
      {
        action: 'servicecycle.documents_stopped',
        entityId: 'w1',
        after: { requestId: 'q9' },
      },
    ]);
  });

  it('refuses to stop when nothing is open', async () => {
    expect(await msg(build({ open: null }).service.stop(USER, 'w1', 'v'))).toBe(
      MSG_NO_OPEN,
    );
  });
});

describe('closeOpenRequest', () => {
  it('closes only the open request of this work and company', async () => {
    const updateMany = jest.fn(() => Promise.resolve({ count: 1 }));
    const tx = {
      documentRequest: {
        findFirst: jest.fn(() => Promise.resolve({ id: 'q1' })),
        updateMany,
      },
    };
    const id = await closeOpenRequest(tx as never, {
      companyId: 'co',
      workId: 'w1',
      userId: 'u1',
      reason: 'WORK_MOVED',
    });
    expect(id).toBe('q1');
    expect(tx.documentRequest.findFirst).toHaveBeenCalledWith({
      where: { companyId: 'co', serviceCycleId: 'w1', closedAt: null },
      select: { id: true },
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'q1', companyId: 'co', closedAt: null },
      data: expect.objectContaining({
        closeReason: 'WORK_MOVED',
        closedById: 'u1',
      }) as unknown,
    });
  });

  it('does nothing when no request is open', async () => {
    const tx = {
      documentRequest: {
        findFirst: () => Promise.resolve(null),
        updateMany: jest.fn(),
      },
    };
    expect(
      await closeOpenRequest(tx as never, {
        companyId: 'co',
        workId: 'w1',
        userId: 'u',
        reason: 'STOPPED',
      }),
    ).toBeNull();
    expect(tx.documentRequest.updateMany).not.toHaveBeenCalled();
  });
});
