import { Injectable, Logger } from '@nestjs/common';
import { describeSafeError } from '../common/errors/describe-error';
import type { Prisma } from '../generated/prisma/client';

/**
 * What the proformas module asks of billing (plan 21, 5.1 and plan 22, 5.6):
 * the period a new proforma bills (the first one for a first payment, the one
 * with the same start for a later period), so it is joined to it. Billing registers the one handler; proformas never import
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
      /** FIRST_PAYMENT joins period 1; LATER_PERIOD joins the period with the same start. */
      purpose?: 'FIRST_PAYMENT' | 'LATER_PERIOD';
      /** Company date (YYYY-MM-DD) of a later period's first day. */
      periodStart?: string | null;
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
      /** FIRST_PAYMENT joins period 1; LATER_PERIOD joins the period with the same start. */
      purpose?: 'FIRST_PAYMENT' | 'LATER_PERIOD';
      /** Company date (YYYY-MM-DD) of a later period's first day. */
      periodStart?: string | null;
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
