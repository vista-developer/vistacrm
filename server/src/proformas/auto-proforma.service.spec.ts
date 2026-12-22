/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import { Prisma } from '../generated/prisma/client';
import { LostLeaseError } from './auto-proforma-lease';
import { Logger } from '@nestjs/common';
import { ConflictException } from '@nestjs/common';
import { readStoredFile } from '../sales-documents/stored-read';
import { AutoProformaService } from './auto-proforma.service';

// The users module pulls in an ES-module JWT package that Jest cannot load.
jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));
jest.mock('../sales-documents/stored-read', () => ({
  readStoredFile: jest.fn((): Promise<Buffer> =>
    Promise.resolve(Buffer.from('%PDF')),
  ),
}));
jest.mock('../common/authorization/has-permission', () => ({
  hasPermission: () => true,
}));
jest.mock('../common/authorization/owner-scope', () => ({
  ...jest.requireActual<object>('../common/authorization/owner-scope'),
  isInScope: () => true,
}));

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);

type Setup = {
  proformaId?: string | null;
  proformaStatus?: 'DRAFT' | 'SENT' | 'CANCELLED';
  emailStartedAt?: Date | null;
  emailedAt?: Date | null;
  attempts?: number;
  firstPayment?: 'NONE' | 'PAID' | 'PROCESSING';
  bank?: object | null;
  canPay?: boolean;
  mailOn?: boolean;
  recipients?: { id: string; name: string; email: string }[];
  mailError?: unknown;
  leaseHeld?: boolean;
  sourceTotal?: string;
  due?: boolean;
  dealStage?: 'OPEN' | 'WON' | 'LOST';
  dealArchived?: boolean;
};

function build(setup: Setup = {}) {
  const job: Record<string, any> = {
    quotationId: 'q1',
    companyId: 'c1',
    dealId: 'd1',
    status: 'PENDING',
    reason: null,
    attempts: setup.attempts ?? 0,
    proformaId: setup.proformaId ?? null,
    emailStartedAt: setup.emailStartedAt ?? null,
    emailedAt: setup.emailedAt ?? null,
    leaseId: null,
    runAfter: null,
  };
  const proforma: Record<string, any> = {
    id: 'p1',
    number: 'PF-1',
    status: setup.proformaStatus ?? 'DRAFT',
    purpose: 'FIRST_PAYMENT',
    billingInterval: 'ONE_TIME',
    periodStart: null,
    periodEnd: null,
    dueOn: new Date('2999-01-10'),
    total: D('1000'),
    vatRate: D('5'),
    currency: 'AED',
    pdfStorageKey: 'k.pdf',
    links: [{ id: 'l1', allowPayment: true }],
  };
  const order: string[] = [];
  const merge = ({ data }: any): void => {
    Object.assign(job, data);
  };
  const tx: any = {
    $queryRaw: jest.fn((strings: TemplateStringsArray) => {
      const text = strings.join('?');
      if (text.includes('SKIP LOCKED')) {
        return Promise.resolve(
          setup.due === false ? [] : [{ quotationId: 'q1' }],
        );
      }
      if (text.includes('"leasedUntil" > now()')) {
        return Promise.resolve(
          setup.leaseHeld === false ? [] : [{ quotationId: 'q1' }],
        );
      }
      return Promise.resolve([]);
    }),
    autoProforma: {
      findUnique: jest.fn(() => Promise.resolve({ ...job })),
      update: jest.fn((args: any) => {
        merge(args);
        return Promise.resolve({ quotationId: 'q1' });
      }),
      updateMany: jest.fn((args: any) => {
        merge(args);
        return Promise.resolve({ count: 1 });
      }),
      createMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    proformaInvoice: {
      // The live first-payment proforma check finds none; reads by id find it.
      findFirst: jest.fn((args: any) =>
        Promise.resolve(args?.where?.status?.in ? null : { ...proforma }),
      ),
    },
    deal: { findFirst: jest.fn(() => Promise.resolve({ ownerId: 'owner' })) },
  };
  const prisma: any = {
    ...tx,
    $transaction: (fn: (t: unknown) => Promise<unknown>) => fn(tx),
    company: {
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({ timezone: 'Asia/Dubai' }),
      ),
    },
    deal: {
      findFirst: jest.fn(() =>
        Promise.resolve({
          ownerId: 'owner',
          accountId: 'a1',
          primaryContactId: 'ct1',
          archivedAt: setup.dealArchived ? new Date() : null,
          stage: { type: setup.dealStage ?? 'OPEN' },
        }),
      ),
    },
  };
  const deals: any = {
    lockForQuotationWrite: jest.fn(() =>
      Promise.resolve({
        id: 'd1',
        archived: setup.dealArchived ?? false,
        stageType: setup.dealStage ?? 'OPEN',
        currency: 'AED',
        billingInterval: 'ONE_TIME',
      }),
    ),
  };
  const payments: any = {
    firstPaymentState: jest.fn(() =>
      Promise.resolve({ state: setup.firstPayment ?? 'NONE' }),
    ),
    canPay: jest.fn(() => setup.canPay ?? true),
  };
  const maker: any = {
    makeWithin: jest.fn(() => {
      order.push('make');
      proforma.status = 'DRAFT';
      return Promise.resolve('p1');
    }),
  };
  const sending: any = {
    issueAutomatically: jest.fn(
      async (
        _actor: unknown,
        _id: string,
        guard: (t: unknown) => Promise<void>,
      ) => {
        order.push('issue');
        await guard(tx);
        proforma.status = 'SENT';
      },
    ),
  };
  const links: any = {
    urlOf: jest.fn((id: string) => `https://app.test/p#token=${id}`),
  };
  const contacts: any = {
    emailsFor: jest.fn((_c: string, _a: string, ids: string[]) =>
      Promise.resolve(
        ids.length === 0
          ? []
          : (setup.recipients ?? [
              { id: 'ct1', name: 'Ann', email: 'ann@client.test' },
            ]),
      ),
    ),
  };
  const mail: any = {
    isConfigured: jest.fn(() => setup.mailOn ?? true),
    send: jest.fn(async (): Promise<void> => {
      order.push('mail');
      await Promise.resolve();
      if (setup.mailError !== undefined) throw setup.mailError as Error;
    }),
  };
  const settings: any = {
    companyBank: jest.fn(() =>
      Promise.resolve(setup.bank === undefined ? { iban: 'x' } : setup.bank),
    ),
    proformaSettings: jest.fn(() =>
      Promise.resolve({
        emailSubject: 'Proforma {number}',
        emailMessage: 'Dear {name}',
      }),
    ),
    companyProfile: jest.fn(() =>
      Promise.resolve({ legalName: 'Firm', email: 'firm@x.test' }),
    ),
  };
  const users: any = {
    recipientFor: jest.fn((_c: string, id: string) =>
      Promise.resolve({
        id,
        name: 'Sam',
        email: 'sam@x.test',
        isActive: true,
        access: {},
      }),
    ),
  };
  const notifications: any = { create: jest.fn(() => Promise.resolve(true)) };
  const quotationSource: any = {
    forDeal: jest.fn(() =>
      Promise.resolve({
        kind: 'ACCEPTED',
        id: 'q1',
        total: setup.sourceTotal ?? '1000.00',
        attentionName: null,
      }),
    ),
    head: jest.fn(() =>
      Promise.resolve({
        number: 'QT-1',
        version: 1,
        status: 'ACCEPTED',
        sentById: 'sender',
        sentToContactIds: ['ct1'],
      }),
    ),
  };
  const audit: any = { record: jest.fn(() => Promise.resolve()) };
  const service = new AutoProformaService(
    prisma,
    deals,
    audit,
    payments,
    maker,
    sending,
    links,
    contacts,
    mail,
    settings,
    users,
    notifications,
    quotationSource,
    {} as any,
  );
  return {
    service,
    job,
    order,
    prisma,
    tx,
    maker,
    sending,
    mail,
    audit,
    notifications,
    payments,
  };
}

describe('AutoProformaService', () => {
  it('does nothing when no job is due', async () => {
    const h = build({ due: false });
    await expect(h.service.tick()).resolves.toBe(0);
    expect(h.maker.makeWithin).not.toHaveBeenCalled();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.tx.autoProforma.update).not.toHaveBeenCalled();
  });

  it('makes, issues and then emails, in that order, and ends DONE', async () => {
    const h = build();
    await h.service.tick();
    expect(h.order).toEqual(['make', 'issue', 'mail']);
    expect(h.job).toMatchObject({ status: 'DONE', reason: null });
    expect(h.job.emailedAt).toBeInstanceOf(Date);
    expect(h.job.emailStartedAt).toBeInstanceOf(Date);
    expect(h.audit.record).toHaveBeenCalledWith(
      expect.anything(),
      { companyId: 'c1', id: null },
      [
        expect.objectContaining({
          action: 'proforma.sent',
          after: expect.objectContaining({ automatic: true, byEmail: true }),
        }),
      ],
    );
  });

  it('sets the proforma id in the same transaction that makes the draft', async () => {
    const h = build();
    await h.service.tick();
    expect(h.tx.autoProforma.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { proformaId: 'p1', attempts: 1 } }),
    );
  });

  it('restarts at the right step: a sent proforma is only emailed', async () => {
    const h = build({ proformaId: 'p1', proformaStatus: 'SENT' });
    await h.service.tick();
    expect(h.order).toEqual(['mail']);
    expect(h.job.status).toBe('DONE');
  });

  it('restarts at the right step: a draft is issued, not made again', async () => {
    const h = build({ proformaId: 'p1', proformaStatus: 'DRAFT' });
    await h.service.tick();
    expect(h.order).toEqual(['issue', 'mail']);
  });

  it('never sends twice: a started email with no result ends as "may not have arrived"', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'SENT',
      emailStartedAt: new Date(),
    });
    await h.service.tick();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.job).toMatchObject({
      status: 'NEEDS_ATTENTION',
      reason: 'MAIL_UNKNOWN',
    });
    expect(h.notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'PROFORMA_ATTENTION',
        dedupeKey: 'auto-proforma:q1',
      }),
      expect.anything(),
    );
  });

  it('only records an email that went out but was never recorded', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'SENT',
      emailStartedAt: new Date(),
      emailedAt: new Date(),
    });
    await h.service.tick();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.job.status).toBe('DONE');
  });

  it('stops quietly when the lease was lost', async () => {
    const h = build({ leaseHeld: false });
    await h.service.tick();
    expect(h.maker.makeWithin).not.toHaveBeenCalled();
    expect(h.job.status).toBe('PENDING');
    expect(h.notifications.create).not.toHaveBeenCalled();
  });

  it('stops when the lease is lost between issuing and emailing', async () => {
    const h = build({ proformaId: 'p1', proformaStatus: 'DRAFT' });
    h.sending.issueAutomatically.mockRejectedValueOnce(new LostLeaseError());
    await h.service.tick();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.job.status).toBe('PENDING');
  });

  it('leaves a sent proforma and rings the bell when mail is off', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'SENT',
      mailOn: false,
    });
    await h.service.tick();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.job).toMatchObject({
      status: 'NEEDS_ATTENTION',
      reason: 'MAIL_OFF',
    });
    expect(h.job.emailStartedAt).toBeNull();
  });

  it('leaves a sent proforma when no contact has an address', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'SENT',
      recipients: [],
    });
    await h.service.tick();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.job.reason).toBe('NO_RECIPIENT');
  });

  it('keeps the draft when there are no bank details and no online payment', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'DRAFT',
      bank: null,
      canPay: false,
    });
    await h.service.tick();
    expect(h.sending.issueAutomatically).not.toHaveBeenCalled();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.job).toMatchObject({
      status: 'NEEDS_ATTENTION',
      reason: 'NO_WAY_TO_PAY',
    });
  });

  it('still sends with bank details when the amount is outside the online limits', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'DRAFT',
      canPay: false,
    });
    await h.service.tick();
    expect(h.order).toEqual(['issue', 'mail']);
    expect(h.job.status).toBe('DONE');
  });

  it('ends quietly when the first payment already arrived', async () => {
    const h = build({ firstPayment: 'PAID' });
    await h.service.tick();
    expect(h.maker.makeWithin).not.toHaveBeenCalled();
    expect(h.job).toMatchObject({ status: 'DONE', reason: 'ALREADY_PAID' });
    expect(h.notifications.create).not.toHaveBeenCalled();
  });

  it('ends quietly for a zero total', async () => {
    const h = build({ sourceTotal: '0.00' });
    await h.service.tick();
    expect(h.job).toMatchObject({ status: 'DONE', reason: 'ZERO_TOTAL' });
  });

  it('does not email when the client paid first', async () => {
    const h = build({ proformaId: 'p1', proformaStatus: 'SENT' });
    h.payments.firstPaymentState.mockResolvedValue({ state: 'PAID' });
    await h.service.tick();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.job).toMatchObject({
      status: 'DONE',
      reason: 'PAID_BEFORE_EMAIL',
    });
  });

  it('a refused email ends the job; the mark that it started stays', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'SENT',
      mailError: Object.assign(new Error('x'), { responseCode: 550 }),
    });
    await h.service.tick();
    expect(h.job).toMatchObject({
      status: 'NEEDS_ATTENTION',
      reason: 'MAIL_FAILED',
    });
  });

  it('an email that was never handed over is tried again later, with the mark cleared', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'SENT',
      mailError: Object.assign(new Error('x'), { code: 'ECONNREFUSED' }),
    });
    await h.service.tick();
    expect(h.job.status).toBe('PENDING');
    expect(h.job.emailStartedAt).toBeNull();
    expect(h.job.runAfter).toBeInstanceOf(Date);
    expect(h.job.leaseId).toBeNull();
  });

  it('an email whose outcome is unknown is never repeated', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'SENT',
      mailError: new Error('connection closed'),
    });
    await h.service.tick();
    expect(h.job).toMatchObject({
      status: 'NEEDS_ATTENTION',
      reason: 'MAIL_UNKNOWN',
    });
    expect(h.mail.send).toHaveBeenCalledTimes(1);
  });

  it('a job whose tries are used up ends instead of looping', async () => {
    const h = build({ attempts: 5, proformaId: 'p1', proformaStatus: 'DRAFT' });
    await h.service.tick();
    expect(h.sending.issueAutomatically).not.toHaveBeenCalled();
    expect(h.job).toMatchObject({
      status: 'NEEDS_ATTENTION',
      reason: 'MAKE_FAILED',
    });
  });

  it('never puts the address or the name of the client in the audit row', async () => {
    const h = build({ proformaId: 'p1', proformaStatus: 'SENT' });
    await h.service.tick();
    expect(JSON.stringify(h.audit.record.mock.calls)).not.toContain(
      'ann@client.test',
    );
  });
});

describe('AutoProformaService: closed deals, refusals and logs', () => {
  it.each([
    ['an archived deal', { dealArchived: true }],
    ['a lost deal', { dealStage: 'LOST' as const }],
  ])('does not email for %s', async (_name, over) => {
    const h = build({ proformaId: 'p1', proformaStatus: 'SENT', ...over });
    await h.service.tick();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.job).toMatchObject({ status: 'DONE', reason: 'DEAL_CLOSED' });
  });

  it('emails for a won deal', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'SENT',
      dealStage: 'WON',
    });
    await h.service.tick();
    expect(h.mail.send).toHaveBeenCalledTimes(1);
  });

  it('a refused issue because the deal closed ends DEAL_CLOSED and is not retried', async () => {
    const h = build({
      proformaId: 'p1',
      proformaStatus: 'DRAFT',
      dealStage: 'LOST',
    });
    h.sending.issueAutomatically.mockRejectedValueOnce(
      new ConflictException('This deal is lost'),
    );
    await h.service.tick();
    expect(h.job).toMatchObject({ status: 'DONE', reason: 'DEAL_CLOSED' });
    expect(h.job.runAfter).toBeNull();
  });

  it('a refused issue because the money came ends ALREADY_PAID', async () => {
    const h = build({ proformaId: 'p1', proformaStatus: 'DRAFT' });
    h.sending.issueAutomatically.mockImplementationOnce(() => {
      h.payments.firstPaymentState.mockResolvedValue({ state: 'PROCESSING' });
      return Promise.reject(new ConflictException('being confirmed'));
    });
    await h.service.tick();
    expect(h.job).toMatchObject({ status: 'DONE', reason: 'ALREADY_PAID' });
  });

  it('any other refusal ends the job instead of looping', async () => {
    const h = build({ proformaId: 'p1', proformaStatus: 'DRAFT' });
    h.sending.issueAutomatically.mockRejectedValueOnce(
      new ConflictException('something else'),
    );
    await h.service.tick();
    expect(h.job).toMatchObject({
      status: 'NEEDS_ATTENTION',
      reason: 'MAKE_FAILED',
    });
  });

  describe('logs', () => {
    let spy: jest.SpyInstance;
    beforeEach(() => {
      spy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });
    afterEach(() => spy.mockRestore());
    const logged = (): string => JSON.stringify(spy.mock.calls);

    it('never quote the address in a mail server reply', async () => {
      const h = build({
        proformaId: 'p1',
        proformaStatus: 'SENT',
        mailError: Object.assign(
          new Error('451 4.2.1 <ann@client.test> mailbox busy'),
          { responseCode: 451 },
        ),
      });
      await h.service.tick();
      expect(spy).toHaveBeenCalled();
      expect(logged()).not.toContain('ann@client.test');
      expect(logged()).toContain('responseCode=451');
    });

    it('never quote a path from a storage error', async () => {
      const h = build({ proformaId: 'p1', proformaStatus: 'SENT' });
      (readStoredFile as jest.Mock).mockRejectedValueOnce(
        Object.assign(
          new Error("ENOENT: no such file, open '/data/secret/k.pdf'"),
          {
            code: 'ENOENT',
          },
        ),
      );
      await h.service.tick();
      expect(spy).toHaveBeenCalled();
      expect(logged()).not.toContain('/data/secret');
      expect(logged()).toContain('ENOENT');
    });
  });
});

describe('requestWithin and kick', () => {
  it('inserts one row, skipping a duplicate, due after the grace time', async () => {
    const h = build();
    await h.service.requestWithin(h.tx, {
      companyId: 'c1',
      dealId: 'd1',
      quotationId: 'q1',
    });
    const call = h.tx.autoProforma.createMany.mock.calls[0][0];
    expect(call.skipDuplicates).toBe(true);
    expect(call.data).toHaveLength(1);
    expect(call.data[0].runAfter.getTime()).toBeGreaterThan(
      Date.now() + 30_000,
    );
  });

  it('kick never throws, even when the database is down', async () => {
    const h = build();
    h.prisma.$transaction = jest.fn(() => Promise.reject(new Error('down')));
    expect(() => h.service.kick('q1')).not.toThrow();
    await h.service.runOne('q1');
  });
});
