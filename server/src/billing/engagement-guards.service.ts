import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AccountArchiveGuardRegistry } from '../accounts/account-archive-guard.registry';
import { EngagementLookupRegistry } from '../client-services/engagement-lookup.registry';
import { DealCloseGuardRegistry } from '../deals/deal-close-guard.registry';
import { Prisma } from '../generated/prisma/client';
import { dateOnly, toDate } from '../sales-documents/dates';
import { FirstCycleRegistry } from '../sales-documents/first-cycle.registry';

export const MSG_DEAL_HAS_SETUP =
  'This deal has a client setup. Cancel the setup first';
export const MSG_DEAL_HAS_ACTIVE_CLIENT = 'This deal has an active client';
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
    private readonly engagementLookup: EngagementLookupRegistry,
  ) {}

  onModuleInit(): void {
    this.dealGuards.register({
      key: 'billing',
      blocks: async (tx, input) => {
        const found = await tx.engagement.findFirst({
          where: {
            companyId: input.companyId,
            dealId: input.dealId,
            // Moving the company is refused for any setup; closing only while
            // it waits; archiving also while the client is active (plan 22, 5.14).
            ...(input.action === 'MOVE_COMPANY'
              ? {}
              : input.action === 'ARCHIVE'
                ? { status: { in: ['PENDING', 'ACTIVE', 'PAUSED'] as const } }
                : { status: 'PENDING' as const }),
          },
          select: { status: true },
        });
        if (found === null) return null;
        return found.status === 'ACTIVE' || found.status === 'PAUSED'
          ? MSG_DEAL_HAS_ACTIVE_CLIENT
          : MSG_DEAL_HAS_SETUP;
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
    // Plan 24, 5.8: client services find a client's active setup through this port.
    this.engagementLookup.register({
      activeForAccountWithin: async (tx, companyId, accountId) => {
        const [row] = await tx.$queryRaw<
          { id: string; endDate: Date | null }[]
        >`
          SELECT "id"::text AS "id", "endDate" FROM "Engagement"
          WHERE "companyId" = ${companyId}::uuid
            AND "accountId" = ${accountId}::uuid
            AND "status" = 'ACTIVE'
          ORDER BY "createdAt" DESC, "id"
          LIMIT 1
          FOR SHARE`;
        return row === undefined
          ? null
          : {
              engagementId: row.id,
              endDate: row.endDate === null ? null : dateOnly(row.endDate),
            };
      },
    });
    this.firstCycles.register({
      cycleFor: async (tx, input) => {
        const later = input.purpose === 'LATER_PERIOD';
        // A later period is found by its start date, never by position.
        if (later && (input.periodStart ?? null) === null) return null;
        const cycle = await tx.billingCycle.findFirst({
          where: {
            companyId: input.companyId,
            ...(later && input.periodStart
              ? { periodStart: toDate(input.periodStart) }
              : { sequence: 1 }),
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
