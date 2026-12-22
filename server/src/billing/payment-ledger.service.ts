import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { AuditService } from '../audit/audit.service';
import type { AuditActor } from '../audit/audit.types';
import { currencyDecimals } from '../settings/currencies';
import {
  Prisma,
  type BillingCycleStatus,
  type EngagementStatus,
} from '../generated/prisma/client';
import {
  BillingMoneyRegistry,
  type PeriodMoney,
  type RecordMoneyInput,
} from '../online-payments/billing-money.registry';
import { dateOnly, toDate } from '../sales-documents/dates';
import { ActivationService } from './activation.service';
import { fitProblem, statusFromPaid } from './cycle-rules';
import { paidDayOf } from './money-mapping';

/** A period with everything above it locked, in the plan's order. */
export type LockedChain = {
  cycle: {
    id: string;
    engagementId: string;
    sequence: number;
    periodStart: Date;
    currency: string;
    amount: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    status: BillingCycleStatus;
  };
  engagement: {
    id: string;
    status: EngagementStatus;
    accountId: string;
    quotationId: string;
  };
};

const REFERENCE_MAX = 100;

/**
 * The only code that writes `Payment` rows and `BillingCycle.paidAmount` and
 * `status` (plan 22, 5.3). Every method runs in the caller's transaction,
 * which already holds the deal lock. Lock order below the deal: company (only
 * when the first money may activate), engagement, period, the period's payment
 * rows by `createdAt, id`. It is also the handler of the `BillingMoneyRegistry`
 * port, so proformas and online payments write money without importing billing.
 */
@Injectable()
export class PaymentLedgerService implements OnModuleInit {
  private readonly logger = new Logger(PaymentLedgerService.name);

  constructor(
    private readonly audit: AuditService,
    private readonly accounts: AccountsService,
    private readonly activation: ActivationService,
    private readonly registry: BillingMoneyRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      recordWithin: (tx, input) => this.recordWithin(tx, input),
      voidMarkWithin: (tx, input) => this.voidMarkWithin(tx, input),
      periodMoney: (db, companyId, ids) => this.periodMoney(db, companyId, ids),
      firstPeriodManual: (db, companyId, dealId) =>
        this.firstPeriodManual(db, companyId, dealId),
    });
  }

  // --- locks and the one place the period's figures are written ----------------

  /**
   * Locks a period of the deal's engagement and what the plan puts above it.
   * Null when the period does not belong to this deal. The caller holds the
   * deal lock, so the reads before the locks stay true.
   */
  async lockChain(
    tx: Prisma.TransactionClient,
    companyId: string,
    dealId: string,
    cycleId: string,
  ): Promise<LockedChain | null> {
    const probe = await tx.billingCycle.findFirst({
      where: { id: cycleId, companyId },
      select: {
        sequence: true,
        engagement: {
          select: {
            id: true,
            dealId: true,
            status: true,
            accountId: true,
          },
        },
      },
    });
    if (probe === null || probe.engagement.dealId !== dealId) return null;
    if (probe.engagement.status === 'PENDING' && probe.sequence === 1) {
      await this.accounts.lockForSetup(
        tx,
        companyId,
        probe.engagement.accountId,
      );
    }
    await tx.$queryRaw`
      SELECT "id" FROM "Engagement"
      WHERE "id" = ${probe.engagement.id}::uuid AND "companyId" = ${companyId}::uuid
      FOR UPDATE`;
    await tx.$queryRaw`
      SELECT "id" FROM "BillingCycle"
      WHERE "id" = ${cycleId}::uuid AND "companyId" = ${companyId}::uuid
      FOR UPDATE`;
    await tx.$queryRaw`
      SELECT "id" FROM "Payment"
      WHERE "billingCycleId" = ${cycleId}::uuid AND "companyId" = ${companyId}::uuid
      ORDER BY "createdAt", "id" FOR UPDATE`;
    const cycle = await tx.billingCycle.findFirst({
      where: { id: cycleId, companyId },
      select: {
        id: true,
        engagementId: true,
        sequence: true,
        periodStart: true,
        currency: true,
        amount: true,
        paidAmount: true,
        status: true,
        engagement: { select: { status: true, quotationId: true } },
      },
    });
    if (cycle === null) return null;
    return {
      cycle: {
        id: cycle.id,
        engagementId: cycle.engagementId,
        sequence: cycle.sequence,
        periodStart: cycle.periodStart,
        currency: cycle.currency,
        amount: cycle.amount,
        paidAmount: cycle.paidAmount,
        status: cycle.status,
      },
      engagement: {
        id: probe.engagement.id,
        status: cycle.engagement.status,
        accountId: probe.engagement.accountId,
        quotationId: cycle.engagement.quotationId,
      },
    };
  }

  /**
   * Works the period's paid amount and status out of its live payments and
   * writes them; the first money on period 1 of a waiting setup activates the
   * client in the same transaction. The period must be locked
   * (`lockChain`). Returns whether this call activated the engagement.
   */
  async applyWithin(
    tx: Prisma.TransactionClient,
    actor: AuditActor,
    chain: LockedChain,
    paymentId: string,
  ): Promise<boolean> {
    const { cycle, engagement } = chain;
    const summed = await tx.payment.aggregate({
      where: {
        companyId: actor.companyId,
        billingCycleId: cycle.id,
        voidedAt: null,
      },
      _sum: { amount: true },
    });
    const paid = summed._sum.amount ?? new Prisma.Decimal(0);
    // A waived period keeps its status; nothing is recorded on one.
    if (cycle.status !== 'WAIVED') {
      await tx.billingCycle.updateMany({
        where: { id: cycle.id, companyId: actor.companyId },
        data: {
          paidAmount: paid,
          status: statusFromPaid(paid, cycle.amount),
        },
      });
    }
    if (cycle.sequence === 1 && engagement.status === 'PENDING' && paid.gt(0)) {
      return this.activation.activateWithin(
        tx,
        actor,
        engagement.id,
        paymentId,
      );
    }
    return false;
  }

  // --- the port ----------------------------------------------------------------

  /** See `BillingMoneyHandler.recordWithin`: idempotent, on the period or waiting. */
  async recordWithin(
    tx: Prisma.TransactionClient,
    input: RecordMoneyInput,
  ): Promise<string | null> {
    if (input.onlinePaymentId !== null) {
      const done = await tx.payment.findFirst({
        where: { onlinePaymentId: input.onlinePaymentId },
        select: { id: true },
      });
      if (done !== null) return null;
    }
    if (input.source === 'PROFORMA_MARK') {
      if (input.proformaId === null || input.actorId === null) {
        throw new Error('A paid mark needs its proforma and the person');
      }
      const done = await tx.payment.findFirst({
        where: {
          proformaId: input.proformaId,
          source: 'PROFORMA_MARK',
          voidedAt: null,
        },
        select: { id: true },
      });
      if (done !== null) return null;
    }
    const company = await tx.company.findFirst({
      where: { id: input.companyId },
      select: { timezone: true },
    });
    if (company === null) throw new Error('Company missing');
    const paidOn = paidDayOf(input, company.timezone);
    if (paidOn === null) throw new Error('A payment needs the day it arrived');

    let chain: LockedChain | null = null;
    const cycleId = await this.periodFor(tx, input);
    if (cycleId !== null) {
      chain = await this.lockChain(tx, input.companyId, input.dealId, cycleId);
      if (
        chain !== null &&
        fitProblem(chain.cycle, {
          currency: input.currency,
          amount: input.amount,
        }) !== null
      ) {
        // It does not fit this period: it waits, and the Billing page shows why.
        chain = null;
      }
    }
    const actor: AuditActor = { companyId: input.companyId, id: input.actorId };
    const created = await tx.payment.create({
      data: {
        companyId: input.companyId,
        dealId: input.dealId,
        billingCycleId: chain === null ? null : chain.cycle.id,
        source: input.source,
        amount: input.amount,
        currency: input.currency,
        paidOn: toDate(paidOn),
        method: input.method,
        reference: input.reference?.slice(0, REFERENCE_MAX) ?? null,
        proformaId: input.proformaId,
        quotationId: input.quotationId,
        onlinePaymentId: input.onlinePaymentId,
        testMode: input.testMode,
        recordedById: input.actorId,
      },
      select: { id: true },
    });
    await this.audit.record(tx, actor, [
      {
        action: 'payment.recorded',
        entityId: created.id,
        after: {
          billingCycleId: chain === null ? null : chain.cycle.id,
          dealId: input.dealId,
          source: input.source,
          amount: input.amount.toFixed(currencyDecimals(input.currency) ?? 2),
          currency: input.currency,
          paidOn,
          method: input.method,
          reference: input.reference?.slice(0, REFERENCE_MAX) ?? null,
          proformaId: input.proformaId,
          onlinePaymentId: input.onlinePaymentId,
          testMode: input.testMode,
        },
      },
    ]);
    const activated =
      chain !== null && (await this.applyWithin(tx, actor, chain, created.id));
    this.logger.log(
      `[billing:record] source=${input.source} payment=${created.id} waiting=${chain === null}`,
    );
    return activated && chain !== null ? chain.engagement.id : null;
  }

  /** See `BillingMoneyHandler.voidMarkWithin`. Nothing to void is not an error. */
  async voidMarkWithin(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      proformaId: string;
      actorId: string;
      reason: string;
    },
  ): Promise<void> {
    const found = await tx.payment.findFirst({
      where: {
        companyId: input.companyId,
        proformaId: input.proformaId,
        source: 'PROFORMA_MARK',
        voidedAt: null,
      },
      select: { id: true, dealId: true, billingCycleId: true },
    });
    if (found === null) return;
    const actor = { companyId: input.companyId, id: input.actorId };
    let chain: LockedChain | null = null;
    if (found.billingCycleId !== null) {
      chain = await this.lockChain(
        tx,
        input.companyId,
        found.dealId,
        found.billingCycleId,
      );
    } else {
      await tx.$queryRaw`
        SELECT "id" FROM "Payment" WHERE "id" = ${found.id}::uuid FOR UPDATE`;
    }
    await this.voidRow(tx, actor, found.id, input.reason);
    if (chain !== null) {
      const fresh = await this.freshChain(tx, input.companyId, chain);
      await this.applyWithin(tx, actor, fresh, found.id);
    }
  }

  /** Marks one payment removed, with who and why. False when it already was. */
  async voidRow(
    tx: Prisma.TransactionClient,
    actor: AuditActor & { id: string },
    paymentId: string,
    reason: string,
  ): Promise<boolean> {
    const written = await tx.payment.updateMany({
      where: { id: paymentId, companyId: actor.companyId, voidedAt: null },
      data: { voidedAt: new Date(), voidedById: actor.id, voidReason: reason },
    });
    if (written.count !== 1) return false;
    await this.audit.record(tx, actor, [
      { action: 'payment.voided', entityId: paymentId, after: { reason } },
    ]);
    return true;
  }

  /** The chain with the period read again (after its payments changed). */
  async freshChain(
    tx: Prisma.TransactionClient,
    companyId: string,
    chain: LockedChain,
  ): Promise<LockedChain> {
    const cycle = await tx.billingCycle.findFirst({
      where: { id: chain.cycle.id, companyId },
      select: { paidAmount: true, status: true },
    });
    if (cycle === null) throw new Error('Billing period missing');
    return { ...chain, cycle: { ...chain.cycle, ...cycle } };
  }

  /** Reads, no lock: what is recorded on the periods of these proformas. */
  async periodMoney(
    db: Pick<Prisma.TransactionClient, 'proformaInvoice'>,
    companyId: string,
    proformaIds: readonly string[],
  ): Promise<Map<string, PeriodMoney>> {
    const out = new Map<string, PeriodMoney>();
    if (proformaIds.length === 0) return out;
    const rows = await db.proformaInvoice.findMany({
      where: {
        companyId,
        id: { in: [...proformaIds] },
        billingCycleId: { not: null },
      },
      select: {
        id: true,
        billingCycle: {
          select: {
            status: true,
            currency: true,
            amount: true,
            paidAmount: true,
            payments: {
              where: { voidedAt: null },
              take: 1,
              select: { id: true },
            },
          },
        },
      },
    });
    for (const row of rows) {
      if (row.billingCycle === null) continue;
      out.set(row.id, {
        status: row.billingCycle.status,
        anyPayment: row.billingCycle.payments.length > 0,
        currency: row.billingCycle.currency,
        amount: row.billingCycle.amount,
        paid: row.billingCycle.paidAmount,
      });
    }
    return out;
  }

  /** Money recorded by hand on the deal's first period, the earliest day. */
  async firstPeriodManual(
    db: Pick<Prisma.TransactionClient, 'payment'>,
    companyId: string,
    dealId: string,
  ): Promise<{ paidOn: string } | null> {
    const found = await db.payment.findFirst({
      where: {
        companyId,
        dealId,
        source: 'MANUAL',
        voidedAt: null,
        billingCycle: { is: { sequence: 1 } },
      },
      orderBy: [{ paidOn: 'asc' }, { id: 'asc' }],
      select: { paidOn: true },
    });
    return found === null ? null : { paidOn: dateOnly(found.paidOn) };
  }

  // --- waiting payments --------------------------------------------------------

  /**
   * Puts the deal's waiting payments that belong to this period on it, oldest
   * first, while the currency matches and the running total fits (plan 22,
   * 5.3). The ones that do not fit stay waiting. Returns how many were put on.
   * The period's engagement must exist; the deal is locked by the caller.
   */
  async attachWaitingWithin(
    tx: Prisma.TransactionClient,
    actor: AuditActor,
    dealId: string,
    cycleId: string,
  ): Promise<number> {
    const chain = await this.lockChain(tx, actor.companyId, dealId, cycleId);
    if (chain === null) return 0;
    await tx.$queryRaw`
      SELECT "id" FROM "Payment"
      WHERE "dealId" = ${dealId}::uuid AND "companyId" = ${actor.companyId}::uuid
        AND "billingCycleId" IS NULL
      ORDER BY "createdAt", "id" FOR UPDATE`;
    const belongs: Prisma.PaymentWhereInput[] = [
      { proforma: { is: { billingCycleId: cycleId } } },
    ];
    if (chain.cycle.sequence === 1) {
      belongs.push(
        { proforma: { is: { purpose: 'FIRST_PAYMENT' } } },
        { quotationId: chain.engagement.quotationId },
      );
    }
    const waiting = await tx.payment.findMany({
      where: {
        companyId: actor.companyId,
        dealId,
        billingCycleId: null,
        voidedAt: null,
        OR: belongs,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, amount: true, currency: true },
    });
    let paid = chain.cycle.paidAmount;
    let first: string | null = null;
    let count = 0;
    for (const payment of waiting) {
      const problem = fitProblem(
        { ...chain.cycle, paidAmount: paid },
        { currency: payment.currency, amount: payment.amount },
      );
      if (problem !== null) continue;
      const written = await tx.payment.updateMany({
        where: {
          id: payment.id,
          companyId: actor.companyId,
          billingCycleId: null,
          voidedAt: null,
        },
        data: { billingCycleId: cycleId, attachedAt: new Date() },
      });
      if (written.count !== 1) continue;
      paid = paid.plus(payment.amount);
      first ??= payment.id;
      count += 1;
      await this.audit.record(tx, actor, [
        {
          action: 'payment.attached',
          entityId: payment.id,
          after: { billingCycleId: cycleId },
        },
      ]);
    }
    if (first !== null) {
      await this.applyWithin(
        tx,
        actor,
        await this.freshChain(tx, actor.companyId, chain),
        first,
      );
    }
    return count;
  }

  /** Every period of the deal's engagement, in order: the job's catch-up pass. */
  async attachWaitingForDealWithin(
    tx: Prisma.TransactionClient,
    actor: AuditActor,
    dealId: string,
  ): Promise<number> {
    const cycles = await tx.billingCycle.findMany({
      where: { companyId: actor.companyId, engagement: { dealId } },
      orderBy: { sequence: 'asc' },
      select: { id: true },
    });
    let total = 0;
    for (const cycle of cycles) {
      total += await this.attachWaitingWithin(tx, actor, dealId, cycle.id);
    }
    return total;
  }

  // --- helpers -----------------------------------------------------------------

  /**
   * The period a source's money belongs to: the proforma's own period, or for
   * an old checkout on a quotation, period 1 of the engagement made from it.
   */
  private async periodFor(
    tx: Prisma.TransactionClient,
    input: RecordMoneyInput,
  ): Promise<string | null> {
    if (input.proformaId !== null) {
      const row = await tx.proformaInvoice.findFirst({
        where: { id: input.proformaId, companyId: input.companyId },
        select: { billingCycleId: true },
      });
      return row?.billingCycleId ?? null;
    }
    if (input.quotationId !== null) {
      const cycle = await tx.billingCycle.findFirst({
        where: {
          companyId: input.companyId,
          sequence: 1,
          engagement: { quotationId: input.quotationId, dealId: input.dealId },
        },
        select: { id: true },
      });
      return cycle?.id ?? null;
    }
    return null;
  }
}
