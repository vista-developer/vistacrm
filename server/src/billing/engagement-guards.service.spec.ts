import { AccountArchiveGuardRegistry } from '../accounts/account-archive-guard.registry';
import { EngagementLookupRegistry } from '../client-services/engagement-lookup.registry';
import { DealCloseGuardRegistry } from '../deals/deal-close-guard.registry';
import { FirstCycleRegistry } from '../sales-documents/first-cycle.registry';
import {
  EngagementGuardsService,
  MSG_DEAL_HAS_ACTIVE_CLIENT,
  MSG_DEAL_HAS_SETUP,
} from './engagement-guards.service';

function build(found: boolean, status: string = 'PENDING') {
  const findFirst = jest.fn(() => Promise.resolve(found ? { status } : null));
  const tx = { engagement: { findFirst } } as never;
  const deals = new DealCloseGuardRegistry();
  new EngagementGuardsService(
    deals,
    new AccountArchiveGuardRegistry(),
    new FirstCycleRegistry(),
    new EngagementLookupRegistry(),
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
      select: { status: true },
    });
  });

  it('looks only at a waiting setup when closing', async () => {
    const { deals, tx, findFirst } = build(false);
    await expect(
      deals.assertCanClose(tx, { ...base, action: 'LOST' }),
    ).resolves.toBeUndefined();
    expect(findFirst).toHaveBeenCalledWith({
      where: { companyId: 'c', dealId: 'd', status: 'PENDING' },
      select: { status: true },
    });
  });

  it('also refuses archiving a deal with an active client', async () => {
    const { deals, tx, findFirst } = build(true, 'ACTIVE');
    await expect(
      deals.assertCanClose(tx, { ...base, action: 'ARCHIVE' }),
    ).rejects.toThrow(MSG_DEAL_HAS_ACTIVE_CLIENT);
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        companyId: 'c',
        dealId: 'd',
        status: { in: ['PENDING', 'ACTIVE', 'PAUSED'] },
      },
      select: { status: true },
    });
  });

  it('keeps the setup message for a waiting setup when archiving', async () => {
    const { deals, tx } = build(true, 'PENDING');
    await expect(
      deals.assertCanClose(tx, { ...base, action: 'ARCHIVE' }),
    ).rejects.toThrow(MSG_DEAL_HAS_SETUP);
  });
});
