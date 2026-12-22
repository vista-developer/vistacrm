import { Injectable, Logger } from '@nestjs/common';
import { describeSafeError } from '../common/errors/describe-error';
import type { Prisma } from '../generated/prisma/client';
import type { AuthUser } from '../common/types/auth-user';

/** What the client's accepted quotation page offers next (plan 20, 4.6 and 5.9). */
export type PublicNextStep =
  | { state: 'NONE' }
  | { state: 'AFTER_ACCEPT' }
  | { state: 'PREPARING' }
  | {
      state: 'READY';
      number: string;
      dueOn: string;
      canPayOnline: boolean;
      testMode: boolean;
    }
  | { state: 'CONTACT' }
  | { state: 'PROCESSING'; testMode: boolean }
  | { state: 'PAID'; testMode: boolean; paidOn: string | null };

/** How the automatic job reads on a page (mirrors `AutoProformaView`). */
export type AutoProformaPublicView = {
  status: 'PENDING' | 'DONE' | 'NEEDS_ATTENTION';
  message: string | null;
  emailedAt: string | null;
};

/** The staff block on the quotation page (plan 20, 4.6 `firstPayment`). */
export type FirstPaymentStaffView = {
  proforma: {
    id: string | null;
    number: string;
    state: 'DRAFT' | 'DUE' | 'OVERDUE' | 'PROCESSING' | 'PAID' | 'CANCELLED';
    testMode: boolean;
  } | null;
  automatic: AutoProformaPublicView | null;
};

/**
 * What the quotations module asks of the proformas module (plan 20, 5.1). The
 * quotations module calls this port; the proformas module registers the one
 * handler. With no handler, every call does nothing or answers null, and
 * accepting still works.
 */
export type FirstProformaHandler = {
  /** In the accepting transaction, after the acceptance is written: one insert, nothing else. */
  requestWithin(
    tx: Prisma.TransactionClient,
    input: { companyId: string; dealId: string; quotationId: string },
  ): Promise<void>;
  /** After the commit. The caller does not await it. Never throws. */
  kick(quotationId: string): void;
  /** What the client's accepted page offers (5.9). */
  publicStep(input: {
    companyId: string;
    dealId: string;
    quotationId: string;
    total: Prisma.Decimal;
    dealOpen: boolean;
    /** The company's time zone, which the caller has already read. */
    timezone: string;
  }): Promise<PublicNextStep>;
  /** The address of the proforma's page, or null when there is none to open. */
  publicUrl(input: {
    companyId: string;
    dealId: string;
    quotationId: string;
  }): Promise<string | null>;
  /** The staff block on the quotation page. */
  staffView(
    user: AuthUser,
    input: { dealId: string; quotationId: string; dealOwnerId: string },
  ): Promise<FirstPaymentStaffView | null>;
};

/** Same pattern as `CatalogUsageRegistry`. */
@Injectable()
export class FirstProformaRegistry {
  private readonly logger = new Logger(FirstProformaRegistry.name);
  private handler: FirstProformaHandler | null = null;

  register(handler: FirstProformaHandler): void {
    this.handler = handler;
  }

  /** Inside the accepting transaction. Nothing without a handler. */
  async requestWithin(
    tx: Prisma.TransactionClient,
    input: { companyId: string; dealId: string; quotationId: string },
  ): Promise<void> {
    if (this.handler === null) return;
    await this.handler.requestWithin(tx, input);
  }

  /** Fire and forget; a failure is never the caller's. */
  kick(quotationId: string): void {
    try {
      this.handler?.kick(quotationId);
    } catch (error) {
      // The timer picks the row up; nothing here may fail an acceptance.
      this.logger.warn(`[first-proforma:kick] ${describeSafeError(error)}`);
    }
  }

  async publicStep(input: {
    companyId: string;
    dealId: string;
    quotationId: string;
    total: Prisma.Decimal;
    dealOpen: boolean;
    /** The company's time zone, which the caller has already read. */
    timezone: string;
  }): Promise<PublicNextStep> {
    if (this.handler === null) {
      return { state: input.total.gt(0) ? 'CONTACT' : 'NONE' };
    }
    return this.handler.publicStep(input);
  }

  async publicUrl(input: {
    companyId: string;
    dealId: string;
    quotationId: string;
  }): Promise<string | null> {
    return this.handler === null ? null : this.handler.publicUrl(input);
  }

  async staffView(
    user: AuthUser,
    input: { dealId: string; quotationId: string; dealOwnerId: string },
  ): Promise<FirstPaymentStaffView | null> {
    return this.handler === null ? null : this.handler.staffView(user, input);
  }
}
