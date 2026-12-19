import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { companyDay } from '../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  QUOTATION_EXPIRY_BATCH,
  QUOTATION_EXPIRY_FIRST_RUN_MS,
  QUOTATION_EXPIRY_INTERVAL_MS,
} from '../common/constants';
import { describeError } from '../common/errors/describe-error';
import { PrismaService } from '../prisma/prisma.service';

/** Tests and one-off scripts never start the timer. */
function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/**
 * Sent quotations past their valid-until day become EXPIRED (plan 19, 5.6).
 * A plain timer that is not awaited and does not keep the process alive. Safe
 * to run twice: a row that is no longer SENT is not touched. Accept, send and
 * mark-sent check the date themselves, so a late run never lets an expired
 * quotation be accepted. Logs carry counts and ids only.
 */
@Injectable()
export class QuotationExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QuotationExpiryService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(
        () => void this.tick(),
        QUOTATION_EXPIRY_INTERVAL_MS,
      );
      this.every.unref();
    }, QUOTATION_EXPIRY_FIRST_RUN_MS);
    this.first.unref();
  }

  onModuleDestroy(): void {
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
  }

  /** One run at a time; never throws. */
  async tick(now: Date = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let expired = 0;
    try {
      const companies = await this.prisma.company.findMany({
        select: { id: true, timezone: true },
      });
      for (const company of companies) {
        try {
          expired += await this.expireCompany(
            company.id,
            companyDay(now, company.timezone),
            now,
          );
        } catch (error) {
          this.logger.error(
            `[quotations:expiry] company=${company.id}: ${describeError(error)}`,
          );
        }
      }
      if (expired > 0) {
        this.logger.log(`[quotations:expiry] expired=${expired}`);
      }
    } catch (error) {
      this.logger.error(`[quotations:expiry] ${describeError(error)}`);
    } finally {
      this.running = false;
    }
    return expired;
  }

  /** Batches of `QUOTATION_EXPIRY_BATCH`, one short transaction each. */
  private async expireCompany(
    companyId: string,
    today: string,
    now: Date,
  ): Promise<number> {
    let total = 0;
    for (;;) {
      const count = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id"::text AS "id" FROM "Quotation"
          WHERE "companyId" = ${companyId}::uuid AND "status" = 'SENT'
            AND "validUntil" < ${today}::date
          ORDER BY "id" LIMIT ${QUOTATION_EXPIRY_BATCH}
          FOR UPDATE SKIP LOCKED`;
        if (rows.length === 0) return 0;
        const ids = rows.map((row) => row.id);
        await tx.quotation.updateMany({
          where: { id: { in: ids }, companyId, status: 'SENT' },
          data: { status: 'EXPIRED', expiredAt: now },
        });
        await this.audit.record(
          tx,
          { companyId, id: null },
          ids.map((id) => ({
            action: 'quotation.expired' as const,
            entityId: id,
          })),
        );
        return ids.length;
      }, DEFAULT_TX_OPTIONS);
      total += count;
      if (count < QUOTATION_EXPIRY_BATCH) return total;
    }
  }
}
