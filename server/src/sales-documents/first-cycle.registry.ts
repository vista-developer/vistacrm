import { Injectable, Logger } from '@nestjs/common';
import { describeSafeError } from '../common/errors/describe-error';
import type { Prisma } from '../generated/prisma/client';

/**
 * What the proformas module asks of billing (plan 21, 5.1): the first period
 * of a deal's setup, so a first-payment proforma made after the setup is
 * joined to it. Billing registers the one handler; proformas never import
 * billing.
 */
export type FirstCycleHandler = {
  /**
   * Inside the proforma's transaction, after the deal lock: the id of the
   * deal's first period when its currency and amount equal the proforma's,
   * else null.
   */
  cycleFor(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      dealId: string;
      currency: string;
      total: Prisma.Decimal | string;
    },
  ): Promise<string | null>;
};

/** Same pattern as `FirstProformaRegistry`: no handler, no change. */
@Injectable()
export class FirstCycleRegistry {
  private readonly logger = new Logger(FirstCycleRegistry.name);
  private handler: FirstCycleHandler | null = null;

  register(handler: FirstCycleHandler): void {
    this.handler = handler;
  }

  async cycleFor(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      dealId: string;
      currency: string;
      total: Prisma.Decimal | string;
    },
  ): Promise<string | null> {
    if (this.handler === null) return null;
    try {
      return await this.handler.cycleFor(tx, input);
    } catch (error) {
      // Covers non-SQL faults only: a failed statement aborts the surrounding
      // transaction, so the proforma then fails at its next statement anyway.
      this.logger.warn(`[first-cycle:cycleFor] ${describeSafeError(error)}`);
      return null;
    }
  }
}
