/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access */
import { Prisma } from '../generated/prisma/client';
import { FirstProformaHandlerService } from './first-proforma.handler';

// The users module pulls in an ES-module JWT package that Jest cannot load.
jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);
const INPUT = {
  companyId: 'c1',
  dealId: 'd1',
  quotationId: 'q1',
  total: D('1000'),
  dealOpen: true,
  timezone: 'Asia/Dubai',
};

type Setup = {
  payment?: Record<string, unknown>;
  proforma?: Record<string, unknown> | null;
  job?: { status: string } | null;
  canPay?: boolean;
};

function build(setup: Setup = {}) {
  const proforma =
    setup.proforma === undefined
      ? {
          number: 'PF-1',
          dueOn: new Date('2999-01-10'),
          total: D('1000'),
          currency: 'AED',
          links: [{ id: 'l1', allowPayment: true }],
        }
      : setup.proforma;
  const prisma: any = {
    company: {
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({ timezone: 'Asia/Dubai' }),
      ),
    },
    proformaInvoice: { findFirst: jest.fn(() => Promise.resolve(proforma)) },
    deal: {
      findFirst: jest.fn(() =>
        Promise.resolve({ archivedAt: null, stage: { type: 'OPEN' } }),
      ),
    },
    autoProforma: {
      findUnique: jest.fn(() => Promise.resolve(setup.job ?? null)),
    },
  };
  const payments: any = {
    mode: 'TEST',
    canPay: jest.fn(() => setup.canPay ?? true),
    firstPaymentState: jest.fn(() =>
      Promise.resolve({
        state: 'NONE',
        number: null,
        paidAt: null,
        paidByHandOn: null,
        testMode: false,
        ...setup.payment,
      }),
    ),
  };
  const links: any = {
    urlOf: jest.fn((id: string) => `https://app.test/p#token=${id}`),
  };
  const handler = new FirstProformaHandlerService(
    { register: jest.fn() } as any,
    prisma,
    { requestWithin: jest.fn(), kick: jest.fn() } as any,
    payments,
    links,
    {} as any,
  );
  return { handler, prisma, payments, links };
}

describe('publicStep (plan 20, 5.9)', () => {
  it('1. paid comes first, by hand or by card, even for a closed deal', async () => {
    const hand = build({
      payment: { state: 'PAID', paidByHandOn: '2026-12-01', testMode: false },
    });
    await expect(
      hand.handler.publicStep({ ...INPUT, dealOpen: false }),
    ).resolves.toEqual({
      state: 'PAID',
      testMode: false,
      paidOn: '2026-12-01',
    });
    const card = build({
      payment: {
        state: 'PAID',
        paidAt: new Date('2026-12-02T22:30:00Z'),
        testMode: true,
      },
    });
    // 22:30 UTC is already the 3rd in Dubai.
    await expect(card.handler.publicStep(INPUT)).resolves.toEqual({
      state: 'PAID',
      testMode: true,
      paidOn: '2026-12-03',
    });
  });

  it('2. a payment being confirmed shows as processing', async () => {
    const h = build({ payment: { state: 'PROCESSING', testMode: true } });
    await expect(h.handler.publicStep(INPUT)).resolves.toEqual({
      state: 'PROCESSING',
      testMode: true,
    });
  });

  it('3. a zero total or a closed deal offers nothing', async () => {
    const h = build();
    await expect(
      h.handler.publicStep({ ...INPUT, total: D('0') }),
    ).resolves.toEqual({ state: 'NONE' });
    await expect(
      h.handler.publicStep({ ...INPUT, dealOpen: false }),
    ).resolves.toEqual({ state: 'NONE' });
  });

  it('4. a sent proforma with an active link inside its window is ready', async () => {
    const h = build();
    await expect(h.handler.publicStep(INPUT)).resolves.toEqual({
      state: 'READY',
      number: 'PF-1',
      dueOn: '2999-01-10',
      canPayOnline: true,
      testMode: true,
    });
  });

  it('4. online payment is offered only with the link switch on and a payable amount', async () => {
    const off = build({
      proforma: {
        number: 'PF-1',
        dueOn: new Date('2999-01-10'),
        total: D('1000'),
        currency: 'AED',
        links: [{ id: 'l1', allowPayment: false }],
      },
    });
    expect(await off.handler.publicStep(INPUT)).toMatchObject({
      state: 'READY',
      canPayOnline: false,
    });
    const tooBig = build({ canPay: false });
    expect(await tooBig.handler.publicStep(INPUT)).toMatchObject({
      canPayOnline: false,
    });
  });

  it('4. only a proforma made from this quotation is looked for', async () => {
    const h = build();
    await h.handler.publicStep(INPUT);
    expect(
      h.prisma.proformaInvoice.findFirst as jest.Mock,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          quotationId: 'q1',
          status: 'SENT',
          purpose: 'FIRST_PAYMENT',
          companyId: 'c1',
        }),
      }),
    );
  });

  it('4. a link whose window is over is not offered', async () => {
    const h = build({
      proforma: {
        number: 'PF-1',
        dueOn: new Date('2020-01-10'),
        total: D('1000'),
        currency: 'AED',
        links: [{ id: 'l1', allowPayment: true }],
      },
    });
    await expect(h.handler.publicStep(INPUT)).resolves.toEqual({
      state: 'CONTACT',
    });
  });

  it('4. a proforma with no active link is not offered', async () => {
    const h = build({
      proforma: {
        number: 'PF-1',
        dueOn: new Date('2999-01-10'),
        total: D('1000'),
        currency: 'AED',
        links: [],
      },
    });
    await expect(h.handler.publicStep(INPUT)).resolves.toEqual({
      state: 'CONTACT',
    });
  });

  it('5. a pending job is "preparing"', async () => {
    const h = build({ proforma: null, job: { status: 'PENDING' } });
    await expect(h.handler.publicStep(INPUT)).resolves.toEqual({
      state: 'PREPARING',
    });
  });

  it('6. otherwise the client is told to contact the firm', async () => {
    const none = build({ proforma: null });
    await expect(none.handler.publicStep(INPUT)).resolves.toEqual({
      state: 'CONTACT',
    });
    const stuck = build({ proforma: null, job: { status: 'NEEDS_ATTENTION' } });
    await expect(stuck.handler.publicStep(INPUT)).resolves.toEqual({
      state: 'CONTACT',
    });
  });
});

describe('publicUrl', () => {
  it('answers only in case 4 and makes no link', async () => {
    const ready = build();
    await expect(
      ready.handler.publicUrl({
        companyId: 'c1',
        dealId: 'd1',
        quotationId: 'q1',
      }),
    ).resolves.toBe('https://app.test/p#token=l1');
    const none = build({ proforma: null });
    await expect(
      none.handler.publicUrl({
        companyId: 'c1',
        dealId: 'd1',
        quotationId: 'q1',
      }),
    ).resolves.toBeNull();
  });
});
