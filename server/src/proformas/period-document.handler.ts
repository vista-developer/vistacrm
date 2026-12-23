import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { dateOnly } from '../sales-documents/dates';
import {
  PeriodDocumentRegistry,
  type PeriodDocument,
  type PeriodDocumentHandler,
} from '../sales-documents/period-document.registry';
import { ProformaLinksService } from './online/proforma-links.service';
import { readProformaContent } from './proforma-content';

/**
 * The proformas side of the `PeriodDocumentRegistry` port (plan 23, 5.1): for
 * given periods, the live `SENT` proforma joined to each, with its client
 * link, its frozen bank block and whether a card payment is being confirmed.
 * Billing reads it for reminders and the period sheet; no person is involved,
 * so no scope is applied: the caller has proved the period.
 */
@Injectable()
export class PeriodDocumentHandlerService
  implements PeriodDocumentHandler, OnModuleInit
{
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: PeriodDocumentRegistry,
    private readonly links: ProformaLinksService,
    private readonly payments: OnlinePaymentsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async forPeriods(
    companyId: string,
    cycleIds: readonly string[],
  ): Promise<Map<string, PeriodDocument>> {
    const out = new Map<string, PeriodDocument>();
    if (cycleIds.length === 0) return out;
    const rows = await this.prisma.proformaInvoice.findMany({
      where: {
        companyId,
        billingCycleId: { in: [...cycleIds] },
        status: 'SENT',
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        number: true,
        dealId: true,
        purpose: true,
        dueOn: true,
        sentAt: true,
        total: true,
        currency: true,
        content: true,
        billingCycleId: true,
        links: {
          where: { revokedAt: null },
          take: 1,
          select: { id: true, allowPayment: true },
        },
        autoPeriodProforma: { select: { billingCycleId: true } },
      },
    });
    for (const row of rows) {
      const cycleId = row.billingCycleId;
      if (cycleId === null || out.has(cycleId)) continue;
      const facts = await this.payments.groupFacts(
        this.prisma,
        companyId,
        { kind: 'PROFORMA', id: row.id },
        { dealId: row.dealId, firstPayment: row.purpose === 'FIRST_PAYMENT' },
      );
      const link = row.links[0];
      const bank = readProformaContent(row.content)?.bank ?? null;
      out.set(cycleId, {
        billingCycleId: cycleId,
        proformaId: row.id,
        number: row.number,
        dueOn: dateOnly(row.dueOn),
        sentAt: row.sentAt,
        linkUrl: link === undefined ? null : this.links.urlOf(link.id),
        payOnline:
          link?.allowPayment === true &&
          this.payments.canPay(row.total, row.currency),
        processing: facts.processing,
        contactCount: await this.audit.sentContactCount(companyId, row.id),
        bank:
          bank === null
            ? null
            : {
                accountName: bank.accountName,
                bankName: bank.bankName,
                iban: bank.iban,
                swift: bank.swift,
              },
        automatic: row.autoPeriodProforma !== null,
      });
    }
    return out;
  }
}
