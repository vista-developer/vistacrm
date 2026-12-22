import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AccountArchiveGuardRegistry } from '../accounts/account-archive-guard.registry';
import { DealCloseGuardRegistry } from '../deals/deal-close-guard.registry';
import { Prisma } from '../generated/prisma/client';
import { FirstCycleRegistry } from '../sales-documents/first-cycle.registry';

export const MSG_DEAL_HAS_SETUP =
  'This deal has a client setup. Cancel the setup first';
export const MSG_COMPANY_IS_CLIENT =
  'This company is a client. Cancel its setup first';

/**
 * What billing tells the other modules (plan 21, 5.1 and 5.9): who may not be
 * closed or archived, and which period a new first proforma belongs to. Each
 * answer reads the engagement tables only; the callers hold the locks.
 */
@Injectable()
export class EngagementGuardsService implements OnModuleInit {
  constructor(
    private readonly dealGuards: DealCloseGuardRegistry,
    private readonly accountGuards: AccountArchiveGuardRegistry,
    private readonly firstCycles: FirstCycleRegistry,
  ) {}

  onModuleInit(): void {
    this.dealGuards.register({
      key: 'billing',
      blocks: async (tx, input) => {
        const found = await tx.engagement.findFirst({
          where: {
            companyId: input.companyId,
            dealId: input.dealId,
            // Moving the company is refused for any setup; closing only while it waits.
            ...(input.action === 'MOVE_COMPANY'
              ? {}
              : { status: 'PENDING' as const }),
          },
          select: { id: true },
        });
        return found === null ? null : MSG_DEAL_HAS_SETUP;
      },
    });
    this.accountGuards.register({
      key: 'billing',
      blocks: async (tx, input) => {
        const found = await tx.engagement.findFirst({
          where: {
            companyId: input.companyId,
            accountId: input.accountId,
            status: { in: ['PENDING', 'ACTIVE', 'PAUSED'] },
          },
          select: { id: true },
        });
        return found === null ? null : MSG_COMPANY_IS_CLIENT;
      },
    });
    this.firstCycles.register({
      cycleFor: async (tx, input) => {
        const cycle = await tx.billingCycle.findFirst({
          where: {
            companyId: input.companyId,
            sequence: 1,
            currency: input.currency,
            engagement: {
              dealId: input.dealId,
              status: { not: 'ENDED' },
            },
          },
          select: { id: true, amount: true },
        });
        return cycle !== null &&
          cycle.amount.equals(new Prisma.Decimal(input.total))
          ? cycle.id
          : null;
      },
    });
  }
}
