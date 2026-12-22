/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment */
import { ConflictException } from '@nestjs/common';
import { lockProformaById } from '../proforma-lock';
import { ProformaLinksService } from './proforma-links.service';

// The users module pulls in an ES-module JWT package that Jest cannot load.
jest.mock('../../users/users.service', () => ({
  UsersService: class UsersService {},
}));
jest.mock('../proforma-lock', () => ({ lockProformaById: jest.fn() }));

type Link = {
  id: string;
  proformaId: string;
  allowPayment: boolean;
  revokedAt: Date | null;
  createdAt: Date;
};

function build(
  links: Link[],
  proforma: Record<string, unknown> = {},
  job: { status: string; leasedUntil: Date | null } | null = null,
) {
  let seq = 0;
  const tx: any = {
    $queryRaw: jest.fn(() =>
      Promise.resolve(job === null ? [] : [{ quotationId: 'q1' }]),
    ),
    autoProforma: {
      findUnique: jest.fn(() => Promise.resolve(job)),
      update: jest.fn(() => Promise.resolve({})),
    },
    proformaLink: {
      findFirst: jest.fn(({ where }: any) =>
        Promise.resolve(
          links
            .filter(
              (l) =>
                l.proformaId === where.proformaId &&
                (where.revokedAt === undefined || l.revokedAt === null),
            )
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ??
            null,
        ),
      ),
      create: jest.fn(({ data }: any) => {
        seq += 1;
        links.push({
          id: `new-${seq}`,
          proformaId: data.proformaId,
          allowPayment: data.allowPayment,
          revokedAt: null,
          createdAt: new Date(Date.now() + seq),
        });
        return Promise.resolve({ id: `new-${seq}` });
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const l of links) {
          if (
            l.proformaId === where.proformaId &&
            l.revokedAt === null &&
            (where.allowPayment === undefined ||
              l.allowPayment === where.allowPayment)
          ) {
            if (data.revokedAt) l.revokedAt = data.revokedAt;
            if (data.allowPayment !== undefined)
              l.allowPayment = data.allowPayment;
            count += 1;
          }
        }
        return Promise.resolve({ count });
      }),
    },
  };
  (lockProformaById as jest.Mock).mockResolvedValue({
    row: { status: 'SENT', deal: { archivedAt: null }, ...proforma },
  });
  const prisma: any = {
    ...tx,
    $transaction: (fn: (t: unknown) => Promise<unknown>) => fn(tx),
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const service = new ProformaLinksService(
    prisma,
    audit as any,
    {} as any,
    'https://app.test',
    'k'.repeat(40),
  );
  return { service, tx, links, audit };
}

const user: any = { id: 'u1', companyId: 'c1' };
const actor = { companyId: 'c1', userId: null };
const link = (extra: Partial<Link> = {}): Link => ({
  id: 'l1',
  proformaId: 'p1',
  allowPayment: true,
  revokedAt: null,
  createdAt: new Date('2026-12-01'),
  ...extra,
});

describe('ProformaLinksService addresses', () => {
  it('puts the token in the fragment, never in the query', () => {
    const h = build([link()]);
    const url = h.service.urlOf('11111111-1111-4111-8111-111111111111');
    expect(url.startsWith('https://app.test/p#token=')).toBe(true);
    expect(url).not.toContain('?');
  });

  it('a token that fails checks no database', async () => {
    const h = build([link()]);
    await expect(h.service.resolve('garbage')).resolves.toBeNull();
    await expect(h.service.resolve(undefined)).resolves.toBeNull();
    expect(h.tx.proformaLink.findFirst).not.toHaveBeenCalled();
  });
});

describe('ProformaLinksService.ensureWithin (the job and send)', () => {
  it('makes a link once, audits it, and does not go through takeover', async () => {
    const h = build([]);
    const id = await h.service.ensureWithin(h.tx, actor, 'p1', true);
    expect(h.links.some((l) => l.id === id)).toBe(true);
    expect(h.tx.autoProforma.findUnique).not.toHaveBeenCalled();
    expect(h.audit.record).toHaveBeenCalledWith(
      h.tx,
      { companyId: 'c1', id: null },
      [expect.objectContaining({ action: 'proforma.link_created' })],
    );
  });

  it('returns the active link without writing', async () => {
    const h = build([link()]);
    await expect(h.service.ensureWithin(h.tx, actor, 'p1')).resolves.toBe('l1');
    expect(h.tx.proformaLink.create).not.toHaveBeenCalled();
  });

  it('a new link keeps "payment off" after the old one was turned off', async () => {
    const h = build([
      link({ allowPayment: false, revokedAt: new Date('2026-12-02') }),
    ]);
    const id = await h.service.ensureWithin(h.tx, actor, 'p1');
    expect(h.links.find((l) => l.id === id)?.allowPayment).toBe(false);
  });
});

describe('ProformaLinksService staff writes', () => {
  it('replace revokes the old link and makes a new one', async () => {
    const h = build([link()]);
    await h.service.replace(user, 'p1');
    expect(h.links.find((l) => l.id === 'l1')?.revokedAt).not.toBeNull();
    expect(h.links.filter((l) => l.revokedAt === null)).toHaveLength(1);
  });

  it.each([
    ['replace', (s: ProformaLinksService) => s.replace(user, 'p1')],
    ['turn off', (s: ProformaLinksService) => s.turnOff(user, 'p1')],
    [
      'switch',
      (s: ProformaLinksService) => s.setAllowPayment(user, 'p1', false),
    ],
  ])(
    '%s is a 409 while the automatic job holds the proforma',
    async (_n, call) => {
      const h = build(
        [link()],
        {},
        {
          status: 'PENDING',
          leasedUntil: new Date(Date.now() + 60_000),
        },
      );
      await expect(call(h.service)).rejects.toThrow(ConflictException);
      expect(h.tx.proformaLink.updateMany).not.toHaveBeenCalled();
    },
  );

  it('a waiting job ends as STAFF when staff change the link', async () => {
    const h = build([link()], {}, { status: 'PENDING', leasedUntil: null });
    await h.service.setAllowPayment(user, 'p1', false);
    expect(h.tx.autoProforma.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'DONE', reason: 'STAFF' }),
      }),
    );
  });

  it('a call for attention stays when staff only change the link', async () => {
    const h = build(
      [link()],
      {},
      { status: 'NEEDS_ATTENTION', leasedUntil: null },
    );
    await h.service.turnOff(user, 'p1');
    expect(h.tx.autoProforma.update).not.toHaveBeenCalled();
  });

  it('refuses a draft, a cancelled proforma and an archived deal', async () => {
    await expect(
      build([link()], { status: 'DRAFT' }).service.replace(user, 'p1'),
    ).rejects.toThrow(/Send the proforma first/);
    await expect(
      build([link()], { status: 'CANCELLED' }).service.turnOff(user, 'p1'),
    ).rejects.toThrow(ConflictException);
    await expect(
      build([link()], { deal: { archivedAt: new Date() } }).service.replace(
        user,
        'p1',
      ),
    ).rejects.toThrow(/Unarchive/);
  });

  it('the switch needs an active link', async () => {
    await expect(
      build([]).service.setAllowPayment(user, 'p1', false),
    ).rejects.toThrow(/Make a link first/);
  });
});
