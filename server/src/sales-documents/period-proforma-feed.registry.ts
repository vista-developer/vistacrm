import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

/** One period the automatic later-period proforma job may work on (plan 23, 5.8). */
export type PeriodProformaCandidate = {
  billingCycleId: string;
  companyId: string;
  dealId: string;
};

/** What the job needs to know about one period at the moment it makes the proforma. */
export type PeriodProformaFacts = {
  billingCycleId: string;
  sequence: number;
  /** YYYY-MM-DD. */
  periodStart: string;
  /** YYYY-MM-DD; null only for one-time work (never a candidate). */
  periodEnd: string | null;
  /** YYYY-MM-DD. */
  dueDate: string;
  currency: string;
  amount: string;
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'WAIVED';
  paidAmount: string;
  engagementStatus: 'PENDING' | 'ACTIVE' | 'PAUSED' | 'ENDED';
  /** The accepted quotation the engagement came from. */
  quotationId: string;
};

export type PeriodProformaFeedHandler = {
  /**
   * The periods that may need an automatic proforma now, company by company
   * with each company's own PERIOD_PROFORMAS setting: sequence 2 or more,
   * UNPAID with nothing paid, engagement ACTIVE, deal not archived, no live
   * proforma joined, no job yet, due today or later, and company time at or
   * after the period's due date minus `daysBefore` at `sendTime`. At most
   * `limit`, oldest due date first.
   */
  candidates(now: Date, limit: number): Promise<PeriodProformaCandidate[]>;
  /** The period as it is now, scoped by company; null when it is gone. */
  facts(
    companyId: string,
    billingCycleId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PeriodProformaFacts | null>;
};

/** Billing registers the one handler; the proformas module reads it. */
@Injectable()
export class PeriodProformaFeed {
  private handler: PeriodProformaFeedHandler | null = null;

  register(handler: PeriodProformaFeedHandler): void {
    this.handler = handler;
  }

  async candidates(
    now: Date,
    limit: number,
  ): Promise<PeriodProformaCandidate[]> {
    if (this.handler === null) return [];
    return this.handler.candidates(now, limit);
  }

  async facts(
    companyId: string,
    billingCycleId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PeriodProformaFacts | null> {
    if (this.handler === null) return null;
    return this.handler.facts(companyId, billingCycleId, tx);
  }
}
