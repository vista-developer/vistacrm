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
          allowPayment: data.allowPayment,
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
const old = (extra: Partial<Link> = {}): Link => ({
  id: 'old',
  quotationId: 'q1',
  allowPayment: false,
  createdAt: new Date('2026-12-01'),
  revokedAt: new Date('2026-12-02'),
  ...extra,
});

describe('payment switch of links (plan 19b part B)', () => {
  it('a new link after turning the old one off keeps "payment off"', async () => {
    const h = build([old()]);
    const id = await h.service.ensureWithin(h.tx, actor, 'q1');
    expect(h.links.find((l) => l.id === id)?.allowPayment).toBe(false);
  });

  it('a version with no link yet starts with payment on', async () => {
    const h = build([old({ quotationId: 'other' })]);
    const id = await h.service.ensureWithin(h.tx, actor, 'q1');
    expect(h.links.find((l) => l.id === id)?.allowPayment).toBe(true);
    await expect(
      h.service.defaultAllowPayment('c1', 'new-version'),
    ).resolves.toBe(true);
  });

  it('the send dialog starts with the newest link of the version, active or not', async () => {
    const h = build([old()]);
    await expect(h.service.defaultAllowPayment('c1', 'q1')).resolves.toBe(
      false,
    );
  });

  it('an explicit choice on send still wins', async () => {
    const h = build([old()]);
    const id = await h.service.ensureWithin(h.tx, actor, 'q1', true);
    expect(h.links.find((l) => l.id === id)?.allowPayment).toBe(true);
    expect(h.audit.record).toHaveBeenCalledWith(
      h.tx,
      actor,
      expect.arrayContaining([
        expect.objectContaining({ action: 'quotation.payment_switched' }),
      ]),
    );
  });
});
