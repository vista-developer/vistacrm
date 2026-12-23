import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { addLocalDays, companyDay } from '../common/company-time';
import { describeSafeError } from '../common/errors/describe-error';
import { type Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { dateOnly, toDate } from '../sales-documents/dates';
import {
  PeriodProformaFeed,
  type PeriodProformaCandidate,
  type PeriodProformaFacts,
  type PeriodProformaFeedHandler,
} from '../sales-documents/period-proforma-feed.registry';
import { SettingsService } from '../settings/settings.service';
import { inProformaWindow } from './period-proforma-window';

/** Most periods read per company and run, so one run always ends. */
const PER_COMPANY_READ = 50;

/**
 * The billing side of the `PeriodProformaFeed` port (plan 23, 5.8): which
 * periods may need an automatic proforma, and the facts the job needs about
 * one of them. Reads only billing's own tables (and the proformas joined to a
 * period by relation); nothing is written.
 */
@Injectable()
export class PeriodProformaFeedService
  implements PeriodProformaFeedHandler, OnModuleInit
{
  private readonly logger = new Logger(PeriodProformaFeedService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly feed: PeriodProformaFeed,
  ) {}

  onModuleInit(): void {
    this.feed.register(this);
  }

  async candidates(
    now: Date,
    limit: number,
  ): Promise<PeriodProformaCandidate[]> {
    const companies = await this.prisma.company.findMany({
      select: { id: true, timezone: true },
      orderBy: { id: 'asc' },
    });
    const out: PeriodProformaCandidate[] = [];
    for (const company of companies) {
      if (out.length >= limit) break;
      try {
        const setting = await this.settings.periodProformaSettings(company.id);
        if (!setting.auto) continue;
        const today = companyDay(now, company.timezone);
        const rows = await this.prisma.billingCycle.findMany({
          where: {
            companyId: company.id,
            sequence: { gte: 2 },
            status: 'UNPAID',
            paidAmount: 0,
            amount: { gt: 0 },
            engagement: {
              status: 'ACTIVE',
              billingInterval: { not: 'ONE_TIME' },
              deal: { archivedAt: null },
            },
            // Never for a period that is already late; and only the ones whose window opened.
            dueDate: {
              gte: toDate(today),
              lte: toDate(addLocalDays(today, setting.daysBefore)),
            },
            proformas: { none: { status: { in: ['DRAFT', 'SENT'] } } },
            autoProforma: null,
          },
          orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
          take: PER_COMPANY_READ,
          select: {
            id: true,
            dueDate: true,
            engagement: { select: { dealId: true } },
          },
        });
        for (const row of rows) {
          if (out.length >= limit) break;
          if (
            !inProformaWindow({
              now,
              dueDate: dateOnly(row.dueDate),
              daysBefore: setting.daysBefore,
              sendTime: setting.sendTime,
              timeZone: company.timezone,
            })
          ) {
            continue;
          }
          out.push({
            billingCycleId: row.id,
            companyId: company.id,
            dealId: row.engagement.dealId,
          });
        }
      } catch (error) {
        // One company's trouble never stops the others.
        this.logger.error(
          `[billing:periodProformaFeed] company=${company.id} ${describeSafeError(error)}`,
        );
      }
    }
    return out;
  }

  async facts(
    companyId: string,
    billingCycleId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PeriodProformaFacts | null> {
    const db = tx ?? this.prisma;
    const row = await db.billingCycle.findFirst({
      where: { id: billingCycleId, companyId },
      select: {
        id: true,
        sequence: true,
        periodStart: true,
        periodEnd: true,
        dueDate: true,
        currency: true,
        amount: true,
        paidAmount: true,
        status: true,
        engagement: { select: { status: true, quotationId: true } },
      },
    });
    if (row === null) return null;
    return {
      billingCycleId: row.id,
      sequence: row.sequence,
      periodStart: dateOnly(row.periodStart),
      periodEnd: row.periodEnd === null ? null : dateOnly(row.periodEnd),
      dueDate: dateOnly(row.dueDate),
      currency: row.currency,
      amount: row.amount.toFixed(2),
      status: row.status,
      paidAmount: row.paidAmount.toFixed(2),
      engagementStatus: row.engagement.status,
      quotationId: row.engagement.quotationId,
    };
  }
}
