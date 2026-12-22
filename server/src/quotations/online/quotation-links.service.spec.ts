/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access */
import { QuotationLinksService } from './quotation-links.service';

type Link = {
  id: string;
  quotationId: string;
  allowPayment: boolean;
  createdAt: Date;
  revokedAt: Date | null;
};

function build(links: Link[]) {
  let seq = 0;
  const tx: any = {
    quotationLink: {
      findFirst: jest.fn(({ where, orderBy }: any) => {
        const list = links
          .filter(
            (l) =>
              l.quotationId === where.quotationId &&
              (where.revokedAt === undefined ||
                l.revokedAt === where.revokedAt),
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        void orderBy;
        return Promise.resolve(list[0] ?? null);
      }),
      create: jest.fn(({ data }: any) => {
        seq += 1;
        links.push({
          id: `new-${seq}`,
          quotationId: data.quotationId,
          allowPayment: true,
          createdAt: new Date(Date.now() + seq),
          revokedAt: null,
        });
        return Promise.resolve({ id: `new-${seq}` });
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const l of links) {
          if (
            l.quotationId === where.quotationId &&
            l.revokedAt === null &&
            (where.allowPayment === undefined ||
              l.allowPayment === where.allowPayment)
          ) {
            if (data.revokedAt) l.revokedAt = data.revokedAt;
            if (data.allowPayment !== undefined) {
              l.allowPayment = data.allowPayment;
            }
            count += 1;
          }
        }
        return Promise.resolve({ count });
      }),
    },
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const prisma: any = {
    ...tx,
    $transaction: (fn: (t: unknown) => Promise<unknown>) => fn(tx),
  };
  const service = new QuotationLinksService(
    prisma,
    audit as any,
    {} as any,
    'https://app.test',
    'k'.repeat(40),
  );
  return { service, tx, links, audit };
}

const actor = { id: 'u1', companyId: 'c1' };
describe('ensureWithin', () => {
  it('makes a link when there is none and audits it once', async () => {
    const h = build([]);
    const id = await h.service.ensureWithin(h.tx, actor, 'q1');
    expect(h.links.some((l) => l.id === id)).toBe(true);
    expect(h.audit.record).toHaveBeenCalledTimes(1);
  });

  it('returns the active link and writes nothing more', async () => {
    const h = build([
      {
        id: 'active',
        quotationId: 'q1',
        allowPayment: true,
        createdAt: new Date('2026-12-01'),
        revokedAt: null,
      },
    ]);
    await expect(h.service.ensureWithin(h.tx, actor, 'q1')).resolves.toBe(
      'active',
    );
    expect(h.tx.quotationLink.create).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
  });
});
