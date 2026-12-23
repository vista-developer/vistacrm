/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access */
import { AutoPeriodProformaService } from './auto-period-proforma.service';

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

type Setup = {
  proformaId?: string | null;
  emailStartedAt?: Date | null;
  emailedAt?: Date | null;
  dealArchived?: boolean;
  paid?: boolean;
  liveProforma?: boolean;
  amount?: string;
  madeJoinsPeriod?: boolean;
};

function build(setup: Setup = {}) {
  const job: Record<string, any> = {
    billingCycleId: 'b1',
    companyId: 'c1',
    dealId: 'd1',
    status: 'PENDING',
    reason: null,
    attempts: 0,
    proformaId: setup.proformaId ?? null,
    emailStartedAt: setup.emailStartedAt ?? null,
    emailedAt: setup.emailedAt ?? null,
  };
  const facts = {
    billingCycleId: 'b1',
    sequence: 2,
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    dueDate: '2027-01-01',
    currency: 'AED',
    amount: setup.amount ?? '1000.00',
    status: setup.paid ? 'PAID' : 'UNPAID',
    paidAmount: setup.paid ? '1000.00' : '0.00',
    engagementStatus: 'ACTIVE',
    quotationId: 'q1',
  };
  const merge = ({ data }: any): void => {
    Object.assign(job, data);
  };
  const tx: any = {
    $queryRaw: jest.fn(() => Promise.resolve([{ billingCycleId: 'b1' }])),
    autoPeriodProforma: {
      findUnique: jest.fn(() => Promise.resolve({ ...job })),
      update: jest.fn((args: any) => {
        merge(args);
        return Promise.resolve({ billingCycleId: 'b1' });
      }),
      updateMany: jest.fn((args: any) => {
        merge(args);
        return Promise.resolve({ count: 1 });
      }),
      createMany: jest.fn(() => Promise.resolve({ count: 0 })),
    },
    proformaInvoice: {
      findFirst: jest.fn((args: any) => {
        if (args?.where?.status?.in) {
          return Promise.resolve(setup.liveProforma ? { id: 'live' } : null);
        }
        if (args?.select?.billingCycleId) {
          return Promise.resolve({
            billingCycleId: setup.madeJoinsPeriod === false ? null : 'b1',
          });
        }
        return Promise.resolve({ status: 'SENT' });
      }),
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
  };
  const deals: any = {
    lockForQuotationWrite: jest.fn(() =>
      Promise.resolve({
        id: 'd1',
        archived: setup.dealArchived ?? false,
        stageType: 'OPEN',
      }),
    ),
  };
  const maker: any = { makeWithin: jest.fn(() => Promise.resolve('p1')) };
  const sending: any = { issueAutomatically: jest.fn() };
  const mail: any = {
    isConfigured: jest.fn(() => true),
    send: jest.fn(() => Promise.resolve()),
  };
  const users: any = {
    recipientFor: jest.fn(() =>
      Promise.resolve({
        id: 'owner',
        isActive: true,
        access: {},
      }),
    ),
  };
  const notifications: any = { create: jest.fn(() => Promise.resolve(true)) };
  const quotationSource: any = {
    forDeal: jest.fn(() =>
      Promise.resolve({ kind: 'ACCEPTED', id: 'q1', attentionName: null }),
    ),
  };
  const feed: any = {
    candidates: jest.fn(() => Promise.resolve([])),
    facts: jest.fn(() => Promise.resolve(facts)),
  };
  const noop: any = {};
  const service = new AutoPeriodProformaService(
    prisma,
    deals,
    { record: jest.fn() } as any,
    noop, // payments
    maker,
    sending,
    noop, // links
    noop, // contacts
    mail,
    noop, // settings
    users,
    notifications,
    quotationSource,
    feed,
    noop, // storage
  );
  return { service, job, maker, mail, sending };
}

async function ended(setup: Setup): Promise<ReturnType<typeof build>> {
  const h = build(setup);
  await h.service.tick();
  return h;
}

describe('AutoPeriodProformaService refusals', () => {
  it('ends DEAL_CLOSED first, even when the period is also paid', async () => {
    const h = await ended({ dealArchived: true, paid: true });
    expect(h.job).toMatchObject({
      status: expect.any(String),
      reason: 'DEAL_CLOSED',
    });
    expect(h.maker.makeWithin).not.toHaveBeenCalled();
  });

  it('ends ALREADY_PAID before looking for staff proformas', async () => {
    const h = await ended({ paid: true, liveProforma: true });
    expect(h.job.reason).toBe('ALREADY_PAID');
    expect(h.maker.makeWithin).not.toHaveBeenCalled();
  });

  it('ends STAFF when a live proforma exists, before the zero-total check', async () => {
    const h = await ended({ liveProforma: true, amount: '0.00' });
    expect(h.job.reason).toBe('STAFF');
    expect(h.maker.makeWithin).not.toHaveBeenCalled();
  });

  it('ends ZERO_TOTAL when the period has nothing to pay', async () => {
    const h = await ended({ amount: '0.00' });
    expect(h.job.reason).toBe('ZERO_TOTAL');
    expect(h.maker.makeWithin).not.toHaveBeenCalled();
  });
});

describe('AutoPeriodProformaService outcomes', () => {
  it('ends NEEDS_ATTENTION as AMOUNT_DIFFERS when the draft does not join the period', async () => {
    const h = await ended({ madeJoinsPeriod: false });
    expect(h.maker.makeWithin).toHaveBeenCalledTimes(1);
    expect(h.job).toMatchObject({
      status: 'NEEDS_ATTENTION',
      reason: 'AMOUNT_DIFFERS',
    });
    expect(h.job.proformaId).toBeNull();
    expect(h.mail.send).not.toHaveBeenCalled();
  });

  it('never emails twice: a started email with no record ends as MAIL_UNKNOWN', async () => {
    const h = await ended({
      proformaId: 'p1',
      emailStartedAt: new Date(),
      emailedAt: null,
    });
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.job).toMatchObject({
      status: 'NEEDS_ATTENTION',
      reason: 'MAIL_UNKNOWN',
    });
  });
});
