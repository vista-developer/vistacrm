import { AccountArchiveGuardRegistry } from '../accounts/account-archive-guard.registry';
import { DealCloseGuardRegistry } from '../deals/deal-close-guard.registry';
import { FirstCycleRegistry } from '../sales-documents/first-cycle.registry';
import {
  EngagementGuardsService,
  MSG_DEAL_HAS_SETUP,
} from './engagement-guards.service';

function build(found: boolean) {
  const findFirst = jest.fn(() => Promise.resolve(found ? { id: 'e' } : null));
  const tx = { engagement: { findFirst } } as never;
  const deals = new DealCloseGuardRegistry();
  new EngagementGuardsService(
    deals,
    new AccountArchiveGuardRegistry(),
    new FirstCycleRegistry(),
  ).onModuleInit();
  return { deals, tx, findFirst };
}

const base = { companyId: 'c', dealId: 'd' };

describe('billing deal guard', () => {
  it('refuses moving the company of a deal with any setup', async () => {
    const { deals, tx, findFirst } = build(true);
    await expect(
      deals.assertCanClose(tx, { ...base, action: 'MOVE_COMPANY' }),
    ).rejects.toThrow(MSG_DEAL_HAS_SETUP);
    expect(findFirst).toHaveBeenCalledWith({
      where: { companyId: 'c', dealId: 'd' },
      select: { id: true },
    });
  });

  it('looks only at a waiting setup when closing', async () => {
    const { deals, tx, findFirst } = build(false);
    await expect(
      deals.assertCanClose(tx, { ...base, action: 'LOST' }),
    ).resolves.toBeUndefined();
    expect(findFirst).toHaveBeenCalledWith({
      where: { companyId: 'c', dealId: 'd', status: 'PENDING' },
      select: { id: true },
    });
  });
});
