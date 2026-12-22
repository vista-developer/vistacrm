/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment */
import { Prisma } from '../../generated/prisma/client';
import { FirstProformaRegistry } from '../../sales-documents/first-proforma.registry';
import { acceptWithin, lockSeriesById } from '../quotation-decision';
import { PublicQuotationService } from './public-quotation.service';

// The users module pulls in an ES-module JWT package that Jest cannot load.
jest.mock('../../users/users.service', () => ({
  UsersService: class UsersService {},
}));
jest.mock('../quotation-decision', () => ({
  acceptWithin: jest.fn(),
  lockSeriesById: jest.fn(),
}));
jest.mock('../quotation-status', () => ({ assertCanDecide: jest.fn() }));
jest.mock('./signature-strokes', () => ({
  parseStrokes: () => [[{ x: 0, y: 0, t: 0 }]],
}));

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);
const TOKEN = 'secret-token-value';

function build(
  over: { kick?: () => void; handler?: boolean; total?: string } = {},
) {
  const row: any = {
    id: 'q1',
    companyId: 'c1',
    dealId: 'd1',
    number: 'QT-1',
    version: 1,
    status: 'SENT',
    currency: 'AED',
    billingInterval: 'ONE_TIME',
    validUntil: new Date('2999-01-01'),
    decidedAt: null,
    subtotal: D('1000'),
    vatRate: D('5'),
    vatAmount: D('50'),
    total: D(over.total ?? '1050'),
    content: null,
    pdfStorageKey: 'a.pdf',
    htmlStorageKey: 'a.html',
    sentBy: { id: 'u1' },
    signature: null,
    company: { name: 'Firm', timezone: 'Asia/Dubai' },
    deal: {
      title: 'Deal',
      ownerId: 'u1',
      archivedAt: null,
      stage: { type: 'OPEN' },
      quotations: [{ version: 1, status: 'SENT' }],
    },
    items: [],
  };
  const calls: string[] = [];
  const tx: any = {};
  const prisma: any = {
    quotation: { findFirst: jest.fn(() => Promise.resolve(row)) },
    $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => {
      calls.push('tx');
      return fn(tx);
    }),
  };
  (lockSeriesById as jest.Mock).mockResolvedValue({
    row: { status: 'SENT' },
    facts: {},
  });
  (acceptWithin as jest.Mock).mockImplementation(() => {
    calls.push('accept');
    row.status = 'ACCEPTED';
    row.decidedAt = new Date();
    row.deal.quotations = [{ version: 1, status: 'ACCEPTED' }];
    return Promise.resolve(true);
  });
  const links: any = {
    resolve: jest.fn(() =>
      Promise.resolve({
        id: 'l1',
        companyId: 'c1',
        quotationId: 'q1',
        firstOpenedAt: new Date(),
      }),
    ),
    lockActive: jest.fn(() => Promise.resolve(true)),
  };
  const registry = new FirstProformaRegistry();
  const handler = {
    requestWithin: jest.fn(() => {
      calls.push('request');
      return Promise.resolve();
    }),
    kick: jest.fn(
      over.kick ??
        (() => {
          calls.push('kick');
        }),
    ),
    publicStep: jest.fn(() => Promise.resolve({ state: 'PREPARING' })),
    publicUrl: jest.fn(),
    staffView: jest.fn(),
  };
  if (over.handler !== false) registry.register(handler as any);
  const storage: any = {
    open: jest.fn(() =>
      Promise.resolve({
        stream: [Buffer.from('x')],
      }),
    ),
  };
  const service = new PublicQuotationService(
    prisma,
    links,
    { moveToAwaitingPayment: jest.fn() } as any,
    { record: jest.fn() } as any,
    { recipientFor: jest.fn(() => Promise.resolve(null)) } as any,
    { create: jest.fn() } as any,
    {} as any,
    {
      companyProfile: jest.fn(() =>
        Promise.resolve({ legalName: 'Firm', email: 'f@x.test', phone: null }),
      ),
    } as any,
    {} as any,
    storage,
    registry,
  );
  return { service, handler, calls, prisma };
}

const dto: any = { name: 'Ann Client', strokes: [[]] };
const origin = { ip: '203.0.113.9', userAgent: 'jest' };

describe('PublicQuotationService.accept and the first proforma', () => {
  it('inserts exactly one job, as the last write of the acceptance', async () => {
    const h = build();
    await h.service.accept(TOKEN, dto, origin);
    expect(h.handler.requestWithin).toHaveBeenCalledTimes(1);
    expect(h.handler.requestWithin).toHaveBeenCalledWith(expect.anything(), {
      companyId: 'c1',
      dealId: 'd1',
      quotationId: 'q1',
    });
    expect(h.calls.indexOf('accept')).toBeLessThan(h.calls.indexOf('request'));
  });

  it('kicks the job after the commit, with the quotation id only', async () => {
    const h = build();
    await h.service.accept(TOKEN, dto, origin);
    expect(h.handler.kick).toHaveBeenCalledWith('q1');
    expect(h.calls.indexOf('request')).toBeLessThan(h.calls.indexOf('kick'));
  });

  it('a kick that throws does not fail the acceptance', async () => {
    const h = build({
      kick: () => {
        throw new Error('boom');
      },
    });
    await expect(h.service.accept(TOKEN, dto, origin)).resolves.toMatchObject({
      state: 'ACCEPTED',
    });
  });

  it('accepts with no handler registered', async () => {
    const h = build({ handler: false });
    const answer: any = await h.service.accept(TOKEN, dto, origin);
    expect(answer.state).toBe('ACCEPTED');
    expect(answer.payment).toEqual({ state: 'CONTACT' });
  });

  it('a failed acceptance inserts nothing and kicks nothing', async () => {
    const h = build();
    (acceptWithin as jest.Mock).mockResolvedValueOnce(false);
    await expect(h.service.accept(TOKEN, dto, origin)).rejects.toThrow();
    expect(h.handler.requestWithin).not.toHaveBeenCalled();
    expect(h.handler.kick).not.toHaveBeenCalled();
  });

  it('answers with the next step and no address, token or internal id', async () => {
    const h = build();
    const answer = await h.service.accept(TOKEN, dto, origin);
    expect((answer as any).payment).toEqual({ state: 'PREPARING' });
    const text = JSON.stringify(answer);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain('http');
    expect(text).not.toContain('d1');
    expect(text).not.toContain('"q1"');
  });

  it('the page of an open quotation offers "after accept" only with a total', async () => {
    const withTotal = await build().service.view(TOKEN);
    expect((withTotal as any).payment).toEqual({ state: 'AFTER_ACCEPT' });
    const zero = await build({ total: '0' }).service.view(TOKEN);
    expect((zero as any).payment).toEqual({ state: 'NONE' });
  });

  it('asks the handler with the company time zone it already read', async () => {
    const h = build();
    await h.service.accept(TOKEN, dto, origin);
    expect(h.handler.publicStep).toHaveBeenCalledWith(
      expect.objectContaining({ timezone: 'Asia/Dubai', dealOpen: true }),
    );
  });
});
