import { ConflictException } from '@nestjs/common';
import { DealCloseGuardRegistry } from './deal-close-guard.registry';

const tx = {} as never;
const input = { companyId: 'c', dealId: 'd', action: 'LOST' as const };

describe('DealCloseGuardRegistry', () => {
  it('allows closing when no guard is registered', async () => {
    await expect(
      new DealCloseGuardRegistry().assertCanClose(tx, input),
    ).resolves.toBeUndefined();
  });

  it('allows closing when every guard answers null', async () => {
    const registry = new DealCloseGuardRegistry();
    registry.register({ key: 'a', blocks: () => Promise.resolve(null) });
    await expect(registry.assertCanClose(tx, input)).resolves.toBeUndefined();
  });

  it('asks the same guards when a deal moves to another company', async () => {
    const registry = new DealCloseGuardRegistry();
    const blocks = jest.fn(() => Promise.resolve('Has a setup'));
    registry.register({ key: 'a', blocks });
    await expect(
      registry.assertCanClose(tx, { ...input, action: 'MOVE_COMPANY' }),
    ).rejects.toThrow(new ConflictException('Has a setup'));
    expect(blocks).toHaveBeenCalledWith(tx, {
      ...input,
      action: 'MOVE_COMPANY',
    });
  });

  it('turns a guard message into a 409', async () => {
    const registry = new DealCloseGuardRegistry();
    registry.register({ key: 'a', blocks: () => Promise.resolve('No') });
    await expect(registry.assertCanClose(tx, input)).rejects.toThrow(
      new ConflictException('No'),
    );
  });
});
