/* eslint-disable @typescript-eslint/no-unsafe-assignment -- jest asymmetric matchers are typed any */
import { NotFoundException } from '@nestjs/common';
import { DealsService } from './deals.service';

type Stage = 'OPEN' | 'WON' | 'LOST';

function build(stageType: Stage, archivedAt: Date | null = null) {
  const tx = {
    deal: {
      findFirst: jest.fn(() =>
        Promise.resolve({
          pipelineId: 'pl',
          stageId: 's1',
          updatedAt: new Date('2027-01-01T00:00:00Z'),
          archivedAt,
          stage: { name: 'Awaiting Payment', type: stageType },
        }),
      ),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    dealStageHistory: { create: jest.fn(() => Promise.resolve({ id: 'h' })) },
  };
  const pipelines = {
    lockWonStage: jest.fn(() => Promise.resolve({ id: 'won', name: 'Won' })),
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const service = new DealsService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    pipelines as never,
    {} as never,
    audit as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { tx, pipelines, service };
}

describe('DealsService.winByPaymentWithin', () => {
  it('moves an open deal to Won with exactly one history row', async () => {
    const h = build('OPEN');
    await expect(
      h.service.winByPaymentWithin(h.tx as never, 'c', 'u', 'd'),
    ).resolves.toBe(true);
    expect(h.tx.deal.updateMany).toHaveBeenCalledTimes(1);
    expect(h.tx.dealStageHistory.create).toHaveBeenCalledTimes(1);
    expect(h.tx.deal.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          stageId: 'won',
          closedAt: expect.any(Date),
        }),
      }),
    );
  });

  it('does nothing when the deal is already Won', async () => {
    const h = build('WON');
    await expect(
      h.service.winByPaymentWithin(h.tx as never, 'c', 'u', 'd'),
    ).resolves.toBe(false);
    expect(h.tx.deal.updateMany).not.toHaveBeenCalled();
    expect(h.tx.dealStageHistory.create).not.toHaveBeenCalled();
  });

  it('leaves a lost or archived deal alone', async () => {
    for (const h of [build('LOST'), build('OPEN', new Date())]) {
      await expect(
        h.service.winByPaymentWithin(h.tx as never, 'c', 'u', 'd'),
      ).resolves.toBe(false);
      expect(h.tx.dealStageHistory.create).not.toHaveBeenCalled();
    }
  });

  it('answers not found for a deal outside the company', async () => {
    const h = build('OPEN');
    h.tx.deal.findFirst.mockResolvedValueOnce(null as never);
    await expect(
      h.service.winByPaymentWithin(h.tx as never, 'c', 'u', 'd'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
