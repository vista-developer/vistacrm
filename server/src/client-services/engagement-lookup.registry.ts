import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

/** The active setup of a client, as client services need it (plan 24, 5.8). */
export type ActiveEngagement = { engagementId: string; endDate: string | null };

/**
 * What client services ask of billing: the client's newest ACTIVE engagement.
 * Billing registers the one handler (the pattern of `FirstCycleRegistry`);
 * client services never read billing's tables. With no handler it answers
 * null, which the caller reports as 409.
 */
export type EngagementLookupHandler = {
  /**
   * In the caller's transaction: the newest ACTIVE engagement of the company's
   * client, locked `FOR SHARE`, or null.
   */
  activeForAccountWithin(
    tx: Prisma.TransactionClient,
    companyId: string,
    accountId: string,
  ): Promise<ActiveEngagement | null>;
};

@Injectable()
export class EngagementLookupRegistry {
  private handler: EngagementLookupHandler | null = null;

  register(handler: EngagementLookupHandler): void {
    this.handler = handler;
  }

  async activeForAccountWithin(
    tx: Prisma.TransactionClient,
    companyId: string,
    accountId: string,
  ): Promise<ActiveEngagement | null> {
    if (this.handler === null) return null;
    return this.handler.activeForAccountWithin(tx, companyId, accountId);
  }
}
