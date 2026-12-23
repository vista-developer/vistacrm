import { ConflictException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { addLocalDays, companyDay } from '../common/company-time';
import {
  QUOTATION_NUMBER_ATTEMPTS,
  QUOTATION_NUMBER_MAX,
} from '../common/constants';
import {
  allocateNumberValue,
  formatNumber,
  periodOf,
} from '../common/numbering';
import type { QuotationDealFacts } from '../deals/deals.types';
import type { Prisma, ProformaPurpose } from '../generated/prisma/client';
import type { QuotationSource } from '../quotations/quotation-source.service';
import { FirstCycleRegistry } from '../sales-documents/first-cycle.registry';
import { toDate } from '../sales-documents/dates';
import {
  quotationTotals,
  type QuotationTotals,
} from '../sales-documents/quotation-totals';
import { auditLine, type DraftLine } from '../sales-documents/sales-lines';
import { SalesLinesService } from '../sales-documents/sales-lines.service';
import { SettingsService } from '../settings/settings.service';
import type { ProformaActor } from './proforma-actor';

const MSG_NUMBER_TAKEN =
  'The next proforma number is already used. Change the numbering in Settings > Proformas';
const MSG_NUMBER_LONG =
  'The proforma number is too long. Shorten the numbering in Settings > Proformas';

/** A number that could not be made. The automatic job ends on it (`NUMBERING`) and does not retry. */
export class ProformaNumberingError extends ConflictException {}

export type LineAmounts = {
  vatRate: string;
  net: string;
  vat: string;
  total: string;
};

export type Amounts = {
  vatRate: string;
  subtotal: string;
  discountTotal: string;
  vatAmount: string;
  total: string;
  perLine: LineAmounts[];
};

export function amountsOf(totals: QuotationTotals): Amounts {
  return {
    vatRate: totals.vatRate,
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    vatAmount: totals.vatAmount,
    total: totals.total,
    perLine: totals.lines.map((line) => ({
      vatRate: totals.vatRate,
      net: line.net,
      vat: line.vat,
      total: line.total,
    })),
  };
}

export type MakeInput = {
  dealId: string;
  deal: QuotationDealFacts;
  /** The accepted quotation, or nothing: a pending one is the caller's refusal. */
  source: Exclude<QuotationSource, { kind: 'PENDING' }>;
  purpose: ProformaPurpose;
  /** YYYY-MM-DD both; null for a first payment. */
  period: { start: string; end: string } | null;
  attentionName: string | null;
  /**
   * YYYY-MM-DD: the due day to print instead of today plus the setting's days
   * (the automatic later-period job uses the period's own due date, plan 23).
   */
  dueOn?: string;
};

/**
 * Makes the rows of a draft proforma (plan 20, 5.4), with no user in it: the
 * staff route and the automatic job both call it, inside their transaction
 * and under the deal lock. The caller has done every check that belongs to its
 * own rules (permissions, scope, which proformas may exist). The number is
 * taken last.
 */
@Injectable()
export class ProformaMakerService {
  constructor(
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly salesLines: SalesLinesService,
    private readonly firstCycles: FirstCycleRegistry,
  ) {}

  async makeWithin(
    tx: Prisma.TransactionClient,
    actor: ProformaActor,
    input: MakeInput,
  ): Promise<string> {
    const { companyId } = actor;
    const { source, deal } = input;
    const later = input.purpose === 'LATER_PERIOD';
    const currency =
      source.kind === 'ACCEPTED' ? source.currency : deal.currency;
    const billingInterval =
      source.kind === 'ACCEPTED'
        ? source.billingInterval
        : deal.billingInterval;
    const [setting, rate] = await Promise.all([
      this.settings.proformaSettings(companyId, tx),
      this.settings.vatRate(companyId, tx),
    ]);
    const now = new Date();
    const today = companyDay(now, actor.timezone);

    // The accepted quotation's lines are copied exactly for the first payment.
    const lines: DraftLine[] =
      source.kind === 'ACCEPTED'
        ? source.items.map((item): DraftLine => ({
            serviceId: item.serviceId,
            packageId: item.packageId,
            name: item.name,
            description: item.description,
            includes: item.includes,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            vatMode: item.vatMode,
            discount: item.discount,
          }))
        : await this.salesLines.firstLines(tx, companyId, deal);
    let amounts: Amounts;
    if (source.kind === 'ACCEPTED' && !later) {
      amounts = {
        vatRate: source.vatRate,
        subtotal: source.subtotal,
        discountTotal: source.discountTotal,
        vatAmount: source.vatAmount,
        total: source.total,
        perLine: source.items.map((item) => ({
          vatRate: item.vatRate,
          net: item.netAmount,
          vat: item.vatAmount,
          total: item.totalAmount,
        })),
      };
    } else {
      amounts = amountsOf(quotationTotals(lines, rate, currency));
    }

    const number = await this.takeNumber(tx, actor, setting, now);
    const dueOn = input.dueOn ?? addLocalDays(today, setting.dueDays);
    // A setup made before this proforma owns the first period (plan 21, 5.1).
    // A later period's proforma joins the period with the same start when the
    // figures equal (plan 22, 5.6).
    const billingCycleId = await this.firstCycles.cycleFor(tx, {
      companyId,
      dealId: input.dealId,
      purpose: input.purpose,
      periodStart: input.period === null ? null : input.period.start,
      currency,
      total: amounts.total,
    });
    const created = await tx.proformaInvoice.create({
      data: {
        companyId,
        dealId: input.dealId,
        quotationId: source.kind === 'ACCEPTED' ? source.id : null,
        number,
        purpose: input.purpose,
        periodStart: input.period === null ? null : toDate(input.period.start),
        periodEnd: input.period === null ? null : toDate(input.period.end),
        currency,
        billingInterval,
        dueOn: toDate(dueOn),
        attentionName: input.attentionName,
        billingCycleId,
        vatRate: amounts.vatRate,
        subtotal: amounts.subtotal,
        discountTotal: amounts.discountTotal,
        vatAmount: amounts.vatAmount,
        total: amounts.total,
        createdById: actor.userId,
      },
      select: { id: true },
    });
    await this.insertItems(tx, companyId, created.id, lines, amounts.perLine);
    await this.audit.record(tx, { companyId, id: actor.userId }, [
      {
        action: 'proforma.created',
        entityId: created.id,
        after: {
          number,
          purpose: input.purpose,
          periodStart: input.period?.start ?? null,
          periodEnd: input.period?.end ?? null,
          dueOn,
          currency,
          total: amounts.total,
          lines: lines.map(auditLine),
        },
      },
    ]);
    return created.id;
  }

  /**
   * The next free number: one counter per company and period, own to
   * proformas. A value whose number is already used is skipped; a deleted
   * draft leaves a gap and numbers are never reused.
   */
  private async takeNumber(
    tx: Prisma.TransactionClient,
    actor: ProformaActor,
    setting: {
      prefix: string;
      numberPattern: string;
      sequenceDigits: number;
      resetEvery: 'YEAR' | 'MONTH' | 'NEVER';
    },
    now: Date,
  ): Promise<string> {
    const { companyId } = actor;
    const day = companyDay(now, actor.timezone);
    const period = periodOf(now, actor.timezone, setting.resetEvery);
    for (let attempt = 0; attempt < QUOTATION_NUMBER_ATTEMPTS; attempt += 1) {
      const value = await allocateNumberValue(
        tx,
        companyId,
        period,
        'PROFORMA',
      );
      const candidate = formatNumber(
        {
          pattern: setting.numberPattern,
          prefix: setting.prefix,
          digits: setting.sequenceDigits,
        },
        day,
        value,
      );
      if (candidate.length > QUOTATION_NUMBER_MAX) {
        throw new ProformaNumberingError(MSG_NUMBER_LONG);
      }
      const taken = await tx.proformaInvoice.findFirst({
        where: { companyId, number: candidate },
        select: { id: true },
      });
      if (taken === null) return candidate;
    }
    throw new ProformaNumberingError(MSG_NUMBER_TAKEN);
  }

  async insertItems(
    tx: Prisma.TransactionClient,
    companyId: string,
    proformaId: string,
    lines: DraftLine[],
    perLine: LineAmounts[],
  ): Promise<void> {
    await tx.proformaItem.createMany({
      data: lines.map((line, position) => {
        const worked = perLine[position];
        if (worked === undefined) throw new Error('Line totals missing');
        return {
          companyId,
          proformaId,
          position,
          serviceId: line.serviceId,
          packageId: line.packageId,
          name: line.name,
          description: line.description,
          ...(line.includes === null ? {} : { includes: line.includes }),
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          vatMode: line.vatMode,
          discount: line.discount,
          vatRate: worked.vatRate,
          netAmount: worked.net,
          vatAmount: worked.vat,
          totalAmount: worked.total,
        };
      }),
    });
  }
}
