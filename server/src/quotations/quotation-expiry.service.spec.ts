/* eslint-disable @typescript-eslint/no-unsafe-return, @typescript-eslint/unbound-method */
import { Logger } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import { QUOTATION_EXPIRY_BATCH } from '../common/constants';
import type { PrismaService } from '../prisma/prisma.service';
import { QuotationExpiryService } from './quotation-expiry.service';

beforeAll(() => Logger.overrideLogger(false));
afterAll(() => Logger.overrideLogger(['log', 'warn', 'error']));

type Raw = { id: string }[];

function ids(count: number, prefix = 'q'): Raw {
  return Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}` }));
}

/**
 * `batches` is what the SELECT ... SKIP LOCKED returns for each company's
 * successive batches, in order; an empty array once the queue is drained.
 */
function build(companies: { id: string; timezone: string }[], batches: Raw[]) {
  const queue = [...batches];
  const tx = {
    $queryRaw: jest.fn(() => Promise.resolve(queue.shift() ?? [])),
    quotation: {
      updateMany: jest.fn(() => Promise.resolve({ count: 0 })),
    },
  };
  const prisma = {
    company: { findMany: jest.fn(() => Promise.resolve(companies)) },
    $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  } as unknown as PrismaService;
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const service = new QuotationExpiryService(
    prisma,
    audit as unknown as AuditService,
  );
  return { service, tx, audit, prisma };
}

const NOW = new Date('2026-12-25T10:00:00Z');

describe('QuotationExpiryService.tick', () => {
  it('expires the sent quotations past their day and writes one audit row each with no actor', async () => {
    const h = build([{ id: 'c1', timezone: 'Asia/Dubai' }], [ids(3)]);
    expect(await h.service.tick(NOW)).toBe(3);
    expect(h.tx.quotation.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['q0', 'q1', 'q2'] },
        companyId: 'c1',
        status: 'SENT',
      },
      data: { status: 'EXPIRED', expiredAt: NOW },
    });
    expect(h.audit.record).toHaveBeenCalledTimes(1);
    expect(h.audit.record).toHaveBeenCalledWith(
      h.tx,
      { companyId: 'c1', id: null },
      [
        { action: 'quotation.expired', entityId: 'q0' },
        { action: 'quotation.expired', entityId: 'q1' },
        { action: 'quotation.expired', entityId: 'q2' },
      ],
    );
  });

  it('runs twice without a second change or a second audit row', async () => {
    const h = build([{ id: 'c1', timezone: 'Asia/Dubai' }], [ids(2), []]);
    expect(await h.service.tick(NOW)).toBe(2);
    expect(await h.service.tick(NOW)).toBe(0);
    expect(h.tx.quotation.updateMany).toHaveBeenCalledTimes(1);
    expect(h.audit.record).toHaveBeenCalledTimes(1);
  });

  it('does nothing and audits nothing when nothing is due', async () => {
    const h = build([{ id: 'c1', timezone: 'Asia/Dubai' }], [[]]);
    expect(await h.service.tick(NOW)).toBe(0);
    expect(h.tx.quotation.updateMany).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it('uses the company day for the cut-off (31 Dec 23:30 UTC is already 1 Jan in Dubai)', async () => {
    const h = build(
      [
        { id: 'dubai', timezone: 'Asia/Dubai' },
        { id: 'utc', timezone: 'UTC' },
      ],
      [],
    );
    await h.service.tick(new Date('2026-12-31T23:30:00Z'));
    const days = h.tx.$queryRaw.mock.calls.map((call) =>
      (call as unknown as unknown[]).slice(1),
    );
    expect(days[0]).toContain('2027-01-01');
    expect(days[1]).toContain('2026-12-31');
  });

  it('only ever selects SENT rows of the company, skipping rows locked by others', async () => {
    const h = build([{ id: 'c1', timezone: 'UTC' }], [[]]);
    await h.service.tick(NOW);
    const call = h.tx.$queryRaw.mock.calls[0] as unknown as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = call[0].join('?');
    expect(sql).toContain(`"status" = 'SENT'`);
    expect(sql).toContain('"companyId"');
    expect(sql).toContain('"validUntil" <');
    expect(sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(call.slice(1)).toContain('c1');
  });

  it('keeps going in batches of QUOTATION_EXPIRY_BATCH until a short batch', async () => {
    const h = build(
      [{ id: 'c1', timezone: 'UTC' }],
      [ids(QUOTATION_EXPIRY_BATCH, 'a'), ids(5, 'b')],
    );
    expect(await h.service.tick(NOW)).toBe(QUOTATION_EXPIRY_BATCH + 5);
    expect(h.audit.record).toHaveBeenCalledTimes(2);
  });

  it('one short transaction per batch', async () => {
    const h = build(
      [{ id: 'c1', timezone: 'UTC' }],
      [ids(QUOTATION_EXPIRY_BATCH), ids(1)],
    );
    await h.service.tick(NOW);
    expect(h.prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('a failing company does not stop the next one, and never throws', async () => {
    const h = build(
      [
        { id: 'bad', timezone: 'UTC' },
        { id: 'good', timezone: 'UTC' },
      ],
      [],
    );
    h.tx.$queryRaw
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(ids(2));
    await expect(h.service.tick(NOW)).resolves.toBe(2);
    expect(h.audit.record).toHaveBeenCalledWith(
      h.tx,
      { companyId: 'good', id: null },
      expect.any(Array),
    );
  });

  it('writes no audit row for a batch whose audit write failed together with the change', async () => {
    const h = build([{ id: 'c1', timezone: 'UTC' }], [ids(1)]);
    h.audit.record.mockRejectedValueOnce(new Error('audit down'));
    // The transaction callback rejects, so the real database undoes the update.
    await expect(h.service.tick(NOW)).resolves.toBe(0);
  });

  it('survives the company list failing', async () => {
    const h = build([], []);
    (h.prisma.company.findMany as jest.Mock).mockRejectedValueOnce(
      new Error('db down'),
    );
    await expect(h.service.tick(NOW)).resolves.toBe(0);
  });

  it('runs one at a time', async () => {
    const h = build([{ id: 'c1', timezone: 'UTC' }], []);
    let release: () => void = () => undefined;
    h.tx.$queryRaw.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve([]);
        }),
    );
    const first = h.service.tick(NOW);
    await new Promise((resolve) => setImmediate(resolve));
    expect(await h.service.tick(NOW)).toBe(0);
    expect(h.tx.$queryRaw).toHaveBeenCalledTimes(1);
    release();
    await first;
    await h.service.tick(NOW);
    expect(h.tx.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it('logs counts only, never ids', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const h = build([{ id: 'c1', timezone: 'UTC' }], [ids(2, 'secret-id-')]);
    await h.service.tick(NOW);
    expect(log).toHaveBeenCalledWith('[quotations:expiry] expired=2');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-id-');
    log.mockRestore();
  });
});

describe('QuotationExpiryService timers', () => {
  afterEach(() => jest.useRealTimers());

  it('starts no timer in a test run (JEST_WORKER_ID is set)', () => {
    jest.useFakeTimers();
    const h = build([], []);
    h.service.onModuleInit();
    expect(jest.getTimerCount()).toBe(0);
    h.service.onModuleDestroy();
  });

  it('starts a timer outside tests, first run after 30 s then hourly, and stops it on shutdown', async () => {
    const worker = process.env.JEST_WORKER_ID;
    const nodeEnv = process.env.NODE_ENV;
    delete process.env.JEST_WORKER_ID;
    process.env.NODE_ENV = 'production';
    jest.useFakeTimers();
    try {
      const h = build([{ id: 'c1', timezone: 'UTC' }], []);
      h.service.onModuleInit();
      expect(jest.getTimerCount()).toBe(1);
      await jest.advanceTimersByTimeAsync(29_999);
      expect(h.prisma.company.findMany).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      expect(h.prisma.company.findMany).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(3_600_000);
      expect(h.prisma.company.findMany).toHaveBeenCalledTimes(2);
      h.service.onModuleDestroy();
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      process.env.JEST_WORKER_ID = worker;
      process.env.NODE_ENV = nodeEnv;
    }
  });
});
