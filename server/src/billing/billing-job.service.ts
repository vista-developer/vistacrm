import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  BILLING_JOB_BATCH,
  BILLING_JOB_FIRST_RUN_MS,
  BILLING_JOB_INTERVAL_MS,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import { describeSafeError } from '../common/errors/describe-error';
import { DealsService } from '../deals/deals.service';
import type { Prisma } from '../generated/prisma/client';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { CycleGeneratorService } from './cycle-generator.service';
import {
  moneyFromMark,
  moneyFromOnline,
  onlineCountsAsMoney,
} from './money-mapping';
import { PaymentLedgerService } from './payment-ledger.service';

/** Tests and one-off scripts never start the timer. */
function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/** The last key of a full batch, or null (start again) when the batch came back short. */
function nextCursor(keys: readonly string[]): string | null {
  return keys.length >= BILLING_JOB_BATCH
    ? (keys[keys.length - 1] ?? null)
    : null;
}

export type BillingJobResult = {
  online: number;
  marks: number;
  attached: number;
  generated: number;
};

/**
 * The billing timer (plan 22, 5.8): a plain `unref`'d timer in the pattern of
 * the online-payment reconciler, first run after 30 seconds, then hourly, one
 * run at a time. Each run (1) catches up money already recorded by features
 * 19b and 20 (card payments and paid marks with no `Payment`, waiting money
 * that now fits a period), then (2) makes the missing later periods. Every
 * item is its own short transaction under the deal lock, at most one batch per
 * kind. It is safe to run twice or on two servers: the unique
 * `onlinePaymentId`, `Payment_one_live_mark` and the period keys make a second
 * run write nothing. Logs carry counts and ids only.
 */
@Injectable()
export class BillingJobService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingJobService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private running = false;
  /**
   * Where each pass stopped. An item that never fits stays in the query, so
   * each run starts after the last one it looked at and wraps round when a
   * batch comes back short; later items are never starved.
   */
  private cursor: {
    online: string | null;
    marks: string | null;
    waiting: string | null;
  } = {
    online: null,
    marks: null,
    waiting: null,
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly deals: DealsService,
    private readonly online: OnlinePaymentsService,
    private readonly ledger: PaymentLedgerService,
    private readonly generator: CycleGeneratorService,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(() => void this.tick(), BILLING_JOB_INTERVAL_MS);
      this.every.unref();
    }, BILLING_JOB_FIRST_RUN_MS);
    this.first.unref();
  }

  onModuleDestroy(): void {
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
  }

  /** One run; never throws. */
  async tick(): Promise<BillingJobResult> {
    const result: BillingJobResult = {
      online: 0,
      marks: 0,
      attached: 0,
      generated: 0,
    };
    if (this.running) return result;
    this.running = true;
    try {
      result.online = await this.catchUpOnline();
      result.marks = await this.catchUpMarks();
      result.attached = await this.catchUpWaiting();
      result.generated = await this.generate();
      if (
        result.online + result.marks + result.attached + result.generated >
        0
      ) {
        this.logger.log(
          `[billing:job] online=${result.online} marks=${result.marks} attached=${result.attached} generated=${result.generated}`,
        );
      }
    } catch (error) {
      this.logger.error(`[billing:job] ${describeSafeError(error)}`);
    } finally {
      this.running = false;
    }
    return result;
  }

  // --- catch-up -----------------------------------------------------------------

  /** Card payments that are PAID and clean but have no `Payment`. */
  private async catchUpOnline(): Promise<number> {
    const rows = await this.prisma.onlinePayment.findMany({
      where: {
        ...this.online.paidWhere(),
        issue: null,
        payment: { is: null },
        ...(this.cursor.online === null
          ? {}
          : { id: { gt: this.cursor.online } }),
      },
      orderBy: [{ id: 'asc' }],
      take: BILLING_JOB_BATCH,
      select: {
        id: true,
        companyId: true,
        status: true,
        issue: true,
        livemode: true,
        receivedAmount: true,
        receivedCurrency: true,
        currency: true,
        paidAt: true,
        providerPaymentId: true,
        proformaId: true,
        quotationId: true,
        proforma: { select: { dealId: true } },
        quotation: { select: { dealId: true } },
      },
    });
    this.cursor.online = nextCursor(rows.map((r) => r.id));
    let done = 0;
    for (const row of rows) {
      const dealId = row.proforma?.dealId ?? row.quotation?.dealId ?? null;
      if (dealId === null || !onlineCountsAsMoney(row, this.online.mode)) {
        continue;
      }
      const input = moneyFromOnline(row, { companyId: row.companyId, dealId });
      if (input === null) continue;
      const ok = await this.item(
        `online=${row.id}`,
        row.companyId,
        dealId,
        async (tx) => {
          await this.ledger.recordWithin(tx, input);
        },
      );
      if (ok) done += 1;
    }
    return done;
  }

  /** Paid marks on sent proformas with no live mirror payment. */
  private async catchUpMarks(): Promise<number> {
    const rows = await this.prisma.proformaInvoice.findMany({
      where: {
        status: 'SENT',
        paidOn: { not: null },
        payments: { none: { source: 'PROFORMA_MARK', voidedAt: null } },
        ...(this.cursor.marks === null
          ? {}
          : { id: { gt: this.cursor.marks } }),
      },
      orderBy: [{ id: 'asc' }],
      take: BILLING_JOB_BATCH,
      select: {
        id: true,
        companyId: true,
        dealId: true,
        total: true,
        currency: true,
        paidOn: true,
        paidMethod: true,
        paidReference: true,
        paidMarkedById: true,
      },
    });
    this.cursor.marks = nextCursor(rows.map((r) => r.id));
    let done = 0;
    for (const row of rows) {
      const input = moneyFromMark(row, row.companyId);
      if (input === null) {
        this.logger.warn(`[billing:job] mark incomplete proforma=${row.id}`);
        continue;
      }
      const ok = await this.item(
        `proforma=${row.id}`,
        row.companyId,
        row.dealId,
        async (tx) => {
          // Still marked now that the deal is locked.
          const fresh = await tx.proformaInvoice.findFirst({
            where: {
              id: row.id,
              companyId: row.companyId,
              status: 'SENT',
              paidOn: { not: null },
            },
            select: { id: true },
          });
          if (fresh !== null) await this.ledger.recordWithin(tx, input);
        },
      );
      if (ok) done += 1;
    }
    return done;
  }

  /** Waiting money of deals that now have a period it fits. */
  private async catchUpWaiting(): Promise<number> {
    const waiting = await this.prisma.payment.findMany({
      where: {
        billingCycleId: null,
        voidedAt: null,
        deal: { engagement: { isNot: null } },
        ...(this.cursor.waiting === null
          ? {}
          : { dealId: { gt: this.cursor.waiting } }),
      },
      distinct: ['dealId'],
      orderBy: [{ dealId: 'asc' }],
      take: BILLING_JOB_BATCH,
      select: { companyId: true, dealId: true },
    });
    this.cursor.waiting = nextCursor(waiting.map((r) => r.dealId));
    let attached = 0;
    for (const row of waiting) {
      let count = 0;
      const ok = await this.item(
        `deal=${row.dealId}`,
        row.companyId,
        row.dealId,
        async (tx) => {
          count = await this.ledger.attachWaitingForDealWithin(
            tx,
            { companyId: row.companyId, id: null },
            row.dealId,
          );
        },
      );
      if (ok) attached += count;
    }
    return attached;
  }

  private async generate(): Promise<number> {
    let made = 0;
    for (const id of await this.generator.dueEngagementIds()) {
      made += await this.generator.generateFor(id);
    }
    return made;
  }

  /**
   * One item in its own transaction under the deal lock; one retry after a
   * deadlock. A failure is logged with ids only and never stops the run.
   */
  private async item(
    label: string,
    companyId: string,
    dealId: string,
    work: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<boolean> {
    const run = (): Promise<boolean> =>
      this.prisma.$transaction(async (tx) => {
        const deal = await this.deals.lockForSystem(tx, companyId, dealId);
        if (deal === null) return false;
        await work(tx);
        return true;
      }, DEFAULT_TX_OPTIONS);
    try {
      try {
        return await run();
      } catch (error) {
        if (!isDeadlock(error)) throw error;
        return await run();
      }
    } catch (error) {
      this.logger.error(`[billing:job] ${label} ${describeSafeError(error)}`);
      return false;
    }
  }
}
