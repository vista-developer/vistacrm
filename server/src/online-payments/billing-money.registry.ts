import { Injectable, Logger } from '@nestjs/common';
import { describeSafeError } from '../common/errors/describe-error';
import type {
  BillingCycleStatus,
  PaymentMethod,
  Prisma,
} from '../generated/prisma/client';

/** What a payment source hands to billing (plan 22, 5.1). */
export type RecordMoneyInput = {
  companyId: string;
  dealId: string;
  /** Null: the system (a card payment, the catch-up pass). */
  actorId: string | null;
  source: 'PROFORMA_MARK' | 'ONLINE';
  proformaId: string | null;
  quotationId: string | null;
  onlinePaymentId: string | null;
  amount: Prisma.Decimal;
  currency: string;
  /** The company day money arrived (`YYYY-MM-DD`), when the source knows it. */
  paidOn: string | null;
  /** The instant money arrived, when the source only knows that; billing turns it into a company day. */
  paidAt: Date | null;
  method: PaymentMethod;
  reference: string | null;
  testMode: boolean;
};

export type PeriodMoney = {
  status: BillingCycleStatus;
  anyPayment: boolean;
  currency: string;
  /** The period's amount and what is paid on it, in the period's currency. */
  amount: Prisma.Decimal;
  paid: Prisma.Decimal;
};

/**
 * What proformas and online payments ask of billing (plan 22, 5.1): a port in
 * the pattern of `FirstCycleRegistry`. Billing registers the one handler;
 * neither caller imports billing. With no handler, writes do nothing and
 * reads answer "no money" (only in unit tests).
 */
export type BillingMoneyHandler = {
  /**
   * In the caller's transaction, which already holds the deal lock.
   * Idempotent. Returns the engagement this payment activated, or null; the
   * caller kicks it after commit.
   */
  recordWithin(
    tx: Prisma.TransactionClient,
    input: RecordMoneyInput,
  ): Promise<string | null>;
  /** Clear-paid-mark: voids the live PROFORMA_MARK payment of this proforma. */
  voidMarkWithin(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      proformaId: string;
      actorId: string;
      reason: string;
    },
  ): Promise<void>;
  /** Reads, no lock: what is recorded on the periods of these proformas. */
  periodMoney(
    db: Pick<Prisma.TransactionClient, 'proformaInvoice'>,
    companyId: string,
    proformaIds: readonly string[],
  ): Promise<Map<string, PeriodMoney>>;
  /** Money recorded by hand on the deal's first period (MANUAL payments only). */
  firstPeriodManual(
    db: Pick<Prisma.TransactionClient, 'payment'>,
    companyId: string,
    dealId: string,
  ): Promise<{ paidOn: string } | null>;
};

@Injectable()
export class BillingMoneyRegistry {
  private readonly logger = new Logger(BillingMoneyRegistry.name);
  private handler: BillingMoneyHandler | null = null;
  private activated: ((engagementId: string) => void) | null = null;

  /** Billing registers what to do after a commit that activated a client. */
  onActivated(callback: (engagementId: string) => void): void {
    this.activated = callback;
  }

  /** After the commit: starts the next periods of a client the money just activated. Never throws. */
  kick(engagementId: string | null): void {
    if (engagementId === null || this.activated === null) return;
    try {
      this.activated(engagementId);
    } catch (error) {
      this.logger.warn(`[billing-money:kick] ${describeSafeError(error)}`);
    }
  }

  register(handler: BillingMoneyHandler): void {
    this.handler = handler;
  }

  /**
   * Writes are not swallowed: money must never be recorded half-way, so a
   * failure fails the caller's transaction and the caller tries again.
   */
  async recordWithin(
    tx: Prisma.TransactionClient,
    input: RecordMoneyInput,
  ): Promise<string | null> {
    if (this.handler === null) return null;
    return this.handler.recordWithin(tx, input);
  }

  async voidMarkWithin(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      proformaId: string;
      actorId: string;
      reason: string;
    },
  ): Promise<void> {
    if (this.handler === null) return;
    await this.handler.voidMarkWithin(tx, input);
  }

  /** A read: a fault is logged and re-thrown, so a payment check fails closed. */
  async periodMoney(
    db: Pick<Prisma.TransactionClient, 'proformaInvoice'>,
    companyId: string,
    proformaIds: readonly string[],
  ): Promise<Map<string, PeriodMoney>> {
    if (this.handler === null || proformaIds.length === 0) return new Map();
    try {
      return await this.handler.periodMoney(db, companyId, proformaIds);
    } catch (error) {
      this.logger.warn(
        `[billing-money:periodMoney] ${describeSafeError(error)}`,
      );
      throw error;
    }
  }

  async firstPeriodManual(
    db: Pick<Prisma.TransactionClient, 'payment'>,
    companyId: string,
    dealId: string,
  ): Promise<{ paidOn: string } | null> {
    if (this.handler === null) return null;
    try {
      return await this.handler.firstPeriodManual(db, companyId, dealId);
    } catch (error) {
      this.logger.warn(
        `[billing-money:firstPeriodManual] ${describeSafeError(error)}`,
      );
      throw error;
    }
  }
}
