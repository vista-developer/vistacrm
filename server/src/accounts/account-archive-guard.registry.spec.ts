import { ConflictException } from '@nestjs/common';
import { AccountArchiveGuardRegistry } from './account-archive-guard.registry';

const tx = {} as never;
const input = { companyId: 'c', accountId: 'a' };

describe('AccountArchiveGuardRegistry', () => {
  it('allows archiving when no guard is registered', async () => {
    await expect(
      new AccountArchiveGuardRegistry().assertCanArchive(tx, input),
    ).resolves.toBeUndefined();
  });

  it('turns a guard message into a 409', async () => {
    const registry = new AccountArchiveGuardRegistry();
    registry.register({ key: 'a', blocks: () => Promise.resolve('Client') });
    await expect(registry.assertCanArchive(tx, input)).rejects.toThrow(
      new ConflictException('Client'),
    );
  });
});
