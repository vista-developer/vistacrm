/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
import { Prisma } from '../generated/prisma/client';
import { FirstProformaRegistry } from './first-proforma.registry';

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);
const INPUT = { companyId: 'c', dealId: 'd', quotationId: 'q' };

describe('FirstProformaRegistry with no handler', () => {
  const registry = new FirstProformaRegistry();

  it('lets an acceptance go through: nothing is inserted and nothing throws', async () => {
    await expect(
      registry.requestWithin({} as any, INPUT),
    ).resolves.toBeUndefined();
    expect(() => registry.kick('q')).not.toThrow();
  });

  it('tells the client to contact the firm when there is something to pay', async () => {
    const base = { ...INPUT, dealOpen: true, timezone: 'Asia/Dubai' };
    await expect(
      registry.publicStep({ ...base, total: D('10') }),
    ).resolves.toEqual({ state: 'CONTACT' });
    await expect(
      registry.publicStep({ ...base, total: D('0') }),
    ).resolves.toEqual({ state: 'NONE' });
  });

  it('has no address and no staff block', async () => {
    await expect(registry.publicUrl(INPUT)).resolves.toBeNull();
    await expect(
      registry.staffView({} as any, {
        dealId: 'd',
        quotationId: 'q',
        dealOwnerId: 'o',
      }),
    ).resolves.toBeNull();
  });
});

describe('FirstProformaRegistry with a handler', () => {
  it('a kick that throws never reaches the caller', () => {
    const registry = new FirstProformaRegistry();
    registry.register({
      requestWithin: jest.fn(),
      kick: jest.fn(() => {
        throw new Error('boom');
      }),
      publicStep: jest.fn(),
      publicUrl: jest.fn(),
      staffView: jest.fn(),
    });
    expect(() => registry.kick('q')).not.toThrow();
  });

  it("a failing insert is the acceptance's to roll back, not swallowed", async () => {
    const registry = new FirstProformaRegistry();
    registry.register({
      requestWithin: jest.fn(() => Promise.reject(new Error('db'))),
    } as any);
    await expect(registry.requestWithin({} as any, INPUT)).rejects.toThrow(
      'db',
    );
  });
});
