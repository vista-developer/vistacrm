/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call */
import { Prisma } from '../../generated/prisma/client';
import { BillingMoneyRegistry } from '../../online-payments/billing-money.registry';
import { ProformaPaymentSubject } from './proforma-payment.subject';

// The users module pulls in an ES-module JWT package that Jest cannot load.
jest.mock('../../users/users.service', () => ({
  UsersService: class UsersService {},
}));

function build(
  over: {
    row?: Record<string, unknown>;
    deal?: Record<string, unknown>;
    links?: { allowPayment: boolean }[];
  } = {},
) {
  const order: string[] = [];
  const tx: any = {
    proformaInvoice: {
      findFirst: jest.fn((args: any) => {
        if (args.select?.dealId) return Promise.resolve({ dealId: 'd1' });
        order.push('row');
        return Promise.resolve({
          number: 'PF-1',
          status: 'SENT',
          purpose: 'FIRST_PAYMENT',
          dueOn: new Date('2999-01-10'),
          paidOn: null,
          total: new Prisma.Decimal('1000'),
          currency: 'AED',
          company: { timezone: 'Asia/Dubai' },
          ...over.row,
        });
      }),
      findMany: jest.fn(() => Promise.resolve([])),
    },
    $queryRaw: jest.fn((strings: TemplateStringsArray) => {
      const text = strings.join('?');
      order.push(text.includes('ProformaLink') ? 'link' : 'proformas');
      return Promise.resolve(
        text.includes('ProformaLink')
          ? (over.links ?? [{ allowPayment: true }])
          : [],
      );
    }),
  };
  const deals: any = {
    lockForQuotationWrite: jest.fn(() => {
      order.push('deal');
      return Promise.resolve({
        archived: false,
        stageType: 'OPEN',
        ...over.deal,
      });
    }),
  };
  const registry: any = { register: jest.fn() };
  const subject = new ProformaPaymentSubject(
    registry,
    deals,
    {} as any,
    {} as any,
    {} as any,
    new BillingMoneyRegistry(),
  );
  return { subject, tx, order, registry };
}

describe('ProformaPaymentSubject.lock', () => {
  it('registers itself as the PROFORMA subject', () => {
    const h = build();
    h.subject.onModuleInit();
    expect(h.registry.register).toHaveBeenCalledWith('PROFORMA', h.subject);
  });

  it('takes the deal, then the proforma rows, then the link', async () => {
    const h = build();
    await h.subject.lock(h.tx, 'c1', 'p1');
    expect(h.order).toEqual(['deal', 'proformas', 'row', 'link']);
  });

  it('is payable for a sent proforma with an active link that allows it', async () => {
    const h = build();
    const locked = await h.subject.lock(h.tx, 'c1', 'p1');
    expect(locked).toMatchObject({
      payable: true,
      dealOpen: true,
      dealId: 'd1',
      firstPayment: true,
      settledByHand: false,
      returnPath: '/p/return',
    });
  });

  it.each([
    ['a draft', { row: { status: 'DRAFT' } }],
    ['a proforma paid by hand', { row: { paidOn: new Date('2026-12-01') } }],
    ['a switch that is off', { links: [{ allowPayment: false }] }],
    ['no active link', { links: [] }],
    ['a window that is over', { row: { dueOn: new Date('2020-01-01') } }],
    ['an archived deal', { deal: { archived: true } }],
    ['a lost deal', { deal: { stageType: 'LOST' } }],
  ])('is not payable with %s', async (_name, over) => {
    const h = build(over);
    expect((await h.subject.lock(h.tx, 'c1', 'p1'))?.payable).toBe(false);
  });

  it('a cancelled proforma is never "open", so a payment that arrives carries an issue', async () => {
    const h = build({ row: { status: 'CANCELLED' } });
    const locked = await h.subject.lock(h.tx, 'c1', 'p1');
    expect(locked).toMatchObject({ payable: false, dealOpen: false });
  });

  it('a won deal is still open', async () => {
    const h = build({ deal: { stageType: 'WON' } });
    expect(await h.subject.lock(h.tx, 'c1', 'p1')).toMatchObject({
      dealOpen: true,
      payable: true,
    });
  });

  it('is null for a proforma of another company', async () => {
    const h = build();
    h.tx.proformaInvoice.findFirst.mockResolvedValueOnce(null);
    await expect(h.subject.lock(h.tx, 'other', 'p1')).resolves.toBeNull();
  });
});
