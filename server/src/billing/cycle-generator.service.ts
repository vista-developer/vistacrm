import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { BillingMoneyRegistry } from '../online-payments/billing-money.registry';
import {
  BILLING_CYCLE_LEAD_DAYS,
  BILLING_CYCLES_PER_RUN_MAX,
  BILLING_JOB_BATCH,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { companyDay } from '../common/company-time';
import { isDeadlock } from '../common/db-helpers';
import { describeSafeError } from '../common/errors/describe-error';
import { ClientServicesService } from '../client-services/client-services.service';
import { DealsService } from '../deals/deals.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProformasService } from '../proformas/proformas.service';
import { dateOnly, toDate } from '../sales-documents/dates';
import { periodsToGenerate } from './cycle-rules';
import { PaymentLedgerService } from './payment-ledger.service';

/**
 * Later periods of active recurring clients (plan 22, 5.7). It only inserts:
 * a paid, invoiced or past period is never rewritten. One transaction per
 * engagement: the deal lock, then the engagement row, then the inserts. The
 * two unique keys make a second run, a second server or a retry insert
 * nothing. No event and no audit row per period; logs carry ids and counts.
 */
@Injectable()
export class CycleGeneratorService implements OnModuleInit {
  private readonly logger = new Logger(CycleGeneratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly deals: DealsService,
    private readonly proformas: ProformasService,
    private readonly ledger: PaymentLedgerService,
    private readonly billingMoney: BillingMoneyRegistry,
    private readonly clientServices: ClientServicesService,
  ) {}

  onModuleInit(): void {
    this.billingMoney.onActivated((id) => this.afterActivated(id));
  }

  /**
   * After the commit that activated an engagement: its later billing periods,
   * and the work of its services (plan 24, 5.4). Neither is awaited; both
   * catch their own errors.
   */
  afterActivated(engagementId: string): void {
    void this.generateFor(engagementId);
    void this.clientServices.generateForEngagement(engagementId);
  }

  /** One engagement; never throws. Returns how many periods were made. */
  async generateFor(engagementId: string): Promise<number> {
    try {
      const run = (): Promise<number> =>
        this.prisma.$transaction(
          (tx) => this.generateWithin(tx, engagementId),
          DEFAULT_TX_OPTIONS,
        );
      try {
        return await run();
      } catch (error) {
        if (!isDeadlock(error)) throw error;
        return await run();
      }
    } catch (error) {
      this.logger.error(
        `[billing:generate] engagement=${engagementId} ${describeSafeError(error)}`,
      );
      return 0;
    }
  }

  /** The engagements that are missing a period now, at most one batch. */
  async dueEngagementIds(): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT e."id"::text AS "id"
      FROM "Engagement" e
      JOIN LATERAL (
        SELECT max("periodEnd") AS "last" FROM "BillingCycle"
        WHERE "engagementId" = e."id"
      ) c ON true
      WHERE e."status" = 'ACTIVE' AND e."billingInterval" <> 'ONE_TIME'
        AND c."last" IS NOT NULL AND c."last" <= CURRENT_DATE + ${BILLING_CYCLE_LEAD_DAYS + 1}::int
        AND (e."endDate" IS NULL OR c."last" < e."endDate")
      ORDER BY c."last", e."id"
      LIMIT ${BILLING_JOB_BATCH}`;
    return rows.map((row) => row.id);
  }

  private async generateWithin(
    tx: Prisma.TransactionClient,
    engagementId: string,
  ): Promise<number> {
    const probe = await tx.engagement.findFirst({
      where: { id: engagementId },
      select: { companyId: true, dealId: true },
    });
    if (probe === null) return 0;
    const { companyId, dealId } = probe;
    const deal = await this.deals.lockForSystem(tx, companyId, dealId);
    if (deal === null) return 0;
    await tx.$queryRaw`
      SELECT "id" FROM "Engagement"
      WHERE "id" = ${engagementId}::uuid AND "companyId" = ${companyId}::uuid
      FOR UPDATE`;
    const engagement = await tx.engagement.findFirst({
      where: { id: engagementId, companyId },
      select: {
        status: true,
        billingInterval: true,
        endDate: true,
        currency: true,
        netAmount: true,
        vatAmount: true,
        amount: true,
        company: { select: { timezone: true } },
        cycles: {
          orderBy: { sequence: 'desc' },
          take: 1,
          select: { sequence: true, periodEnd: true },
        },
      },
    });
    if (
      engagement === null ||
      engagement.status !== 'ACTIVE' ||
      engagement.billingInterval === 'ONE_TIME'
    ) {
      return 0;
    }
    const latest = engagement.cycles[0];
    const planned = periodsToGenerate({
      interval: engagement.billingInterval,
      latestPeriodEnd:
        latest?.periodEnd == null ? null : dateOnly(latest.periodEnd),
      latestSequence: latest?.sequence ?? 0,
      endDate:
        engagement.endDate === null ? null : dateOnly(engagement.endDate),
      today: companyDay(new Date(), engagement.company.timezone),
      leadDays: BILLING_CYCLE_LEAD_DAYS,
      cap: BILLING_CYCLES_PER_RUN_MAX,
    });
    if (planned.length === 0) return 0;
    const created = await tx.billingCycle.createMany({
      data: planned.map((period) => ({
        companyId,
        engagementId,
        sequence: period.sequence,
        periodStart: toDate(period.periodStart),
        periodEnd: toDate(period.periodEnd),
        dueDate: toDate(period.dueDate),
        currency: engagement.currency,
        netAmount: engagement.netAmount,
        vatAmount: engagement.vatAmount,
        amount: engagement.amount,
      })),
      skipDuplicates: true,
    });
    // A proforma made before its period existed joins it, and waiting money lands on it.
    for (const period of planned) {
      const cycle = await tx.billingCycle.findFirst({
        where: {
          companyId,
          engagementId,
          periodStart: toDate(period.periodStart),
        },
        select: { id: true },
      });
      if (cycle === null) continue;
      await this.proformas.linkLaterToCycleWithin(tx, companyId, dealId, {
        id: cycle.id,
        periodStart: period.periodStart,
        currency: engagement.currency,
        amount: engagement.amount,
      });
      await this.ledger.attachWaitingWithin(
        tx,
        { companyId, id: null },
        dealId,
        cycle.id,
      );
    }
    this.logger.log(
      `[billing:generate] engagement=${engagementId} created=${created.count}`,
    );
    return created.count;
  }
}
