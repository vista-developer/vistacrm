import { ActivationService } from './activation.service';

function build(updated: number) {
  const tx = {
    engagement: {
      updateMany: jest.fn(() => Promise.resolve({ count: updated })),
      findFirst: jest.fn(() =>
        Promise.resolve({ accountId: 'a1', dealId: 'd1' }),
      ),
    },
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const accounts = { becomeClientWithin: jest.fn(() => Promise.resolve()) };
  const deals = { winByPaymentWithin: jest.fn(() => Promise.resolve(true)) };
  const clientServices = {
    startWithin: jest.fn(() => Promise.resolve(2)),
  };
  const service = new ActivationService(
    audit as never,
    accounts as never,
    deals as never,
    clientServices as never,
  );
  return { tx, audit, accounts, deals, clientServices, service };
}

const actor = { companyId: 'c1', id: 'u1' };

describe('ActivationService', () => {
  it('activates the engagement, the company and the deal once', async () => {
    const h = build(1);
    await expect(
      h.service.activateWithin(h.tx as never, actor, 'e1', 'p1'),
    ).resolves.toBe(true);
    expect(h.tx.engagement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'e1', companyId: 'c1', status: 'PENDING' },
      }),
    );
    expect(h.accounts.becomeClientWithin).toHaveBeenCalledWith(
      h.tx,
      'c1',
      'u1',
      'a1',
    );
    expect(h.deals.winByPaymentWithin).toHaveBeenCalledWith(
      h.tx,
      'c1',
      'u1',
      'd1',
    );
    expect(h.audit.record).toHaveBeenCalledTimes(1);
    expect(h.clientServices.startWithin).toHaveBeenCalledTimes(1);
    expect(h.clientServices.startWithin).toHaveBeenCalledWith(h.tx, 'c1', 'e1');
  });

  it('writes nothing when the engagement is already active', async () => {
    const h = build(0);
    await expect(
      h.service.activateWithin(h.tx as never, actor, 'e1', 'p2'),
    ).resolves.toBe(false);
    expect(h.accounts.becomeClientWithin).not.toHaveBeenCalled();
    expect(h.deals.winByPaymentWithin).not.toHaveBeenCalled();
    expect(h.clientServices.startWithin).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
  });
});
