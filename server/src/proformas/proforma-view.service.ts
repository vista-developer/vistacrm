import { Injectable, NotFoundException } from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import { companyDay } from '../common/company-time';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import {
  BillingMoneyRegistry,
  type PeriodMoney,
} from '../online-payments/billing-money.registry';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import { canPayOnline } from '../online-payments/minor-units';
import type { PaymentRow } from '../online-payments/online-payments.types';
import {
  badgeOf,
  counts,
  documentPayment,
} from '../online-payments/payment-views';
import { PrismaService } from '../prisma/prisma.service';
import { dateOnly } from '../sales-documents/dates';
import { SalesLinesService } from '../sales-documents/sales-lines.service';
import { currencyDecimals } from '../settings/currencies';
import { SettingsService } from '../settings/settings.service';
import type { QuotationDealRef } from '../quotations/quotations.types';
import {
  FULL,
  NO_MONEY,
  factsOf,
  proformaScope,
  stateOf,
  type FullRow,
  type ListRow,
} from './proforma-rows';
import { autoView } from './auto-proforma-rules';
import { ProformaLinksService } from './online/proforma-links.service';
import { proformaActions, type MoneyFacts } from './proforma-status';
import type { ProformaDetail, ProformaListItem } from './proformas.types';

const MSG_NOT_FOUND = 'Proforma not found';
const DEALS = PermissionModule.DEALS;
const QUOTATIONS = PermissionModule.QUOTATIONS;

/** What the money of one proforma says, with the quotation it came through. */
type MoneyRead = {
  money: MoneyFacts;
  testMode: boolean;
  /** The proforma's own payment attempts, newest first. */
  own: PaymentRow[];
  /** What is recorded on the period the proforma bills, or null. */
  period: PeriodMoney | null;
};

/**
 * Reads of proformas for people (plan 20, 4.5): list items, the detail and the
 * payment facts behind the state. No writes and no locks. Money comes from
 * the paid-by-hand mark, the proforma's own card payments and, for a first
 * payment, a payment made through the quotation before feature 20.
 */
@Injectable()
export class ProformaViewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salesLines: SalesLinesService,
    private readonly payments: OnlinePaymentsService,
    private readonly settings: SettingsService,
    private readonly links: ProformaLinksService,
    private readonly billingMoney: BillingMoneyRegistry,
  ) {}

  /** Two queries for the whole page: the proformas' own payments and the quotation payments behind first-payment rows. */
  async moneyFor(
    companyId: string,
    rows: readonly Pick<ListRow, 'id' | 'purpose' | 'quotationId'>[],
  ): Promise<Map<string, MoneyRead>> {
    const out = new Map<string, MoneyRead>();
    const quotationIds = [
      ...new Set(
        rows.flatMap((row) =>
          row.purpose === 'FIRST_PAYMENT' && row.quotationId !== null
            ? [row.quotationId]
            : [],
        ),
      ),
    ];
    const [attempts, ownAttempts, periods] = await Promise.all([
      this.payments.rowsFor(companyId, 'QUOTATION', quotationIds),
      this.payments.rowsFor(
        companyId,
        'PROFORMA',
        rows.map((row) => row.id),
      ),
      // What is recorded on the period each proforma bills (plan 22, 5.5).
      this.billingMoney.periodMoney(
        this.prisma,
        companyId,
        rows.map((row) => row.id),
      ),
    ]);
    const mode = this.payments.mode;
    for (const row of rows) {
      const badge =
        row.purpose === 'FIRST_PAYMENT' && row.quotationId !== null
          ? badgeOf(attempts.get(row.quotationId) ?? [], mode)
          : null;
      const own = ownAttempts.get(row.id) ?? [];
      const ownBadge = badgeOf(own, mode);
      const shown = ownBadge ?? badge;
      out.set(row.id, {
        money: {
          ...NO_MONEY,
          paidOnline: ownBadge?.status === 'PAID',
          processingOnline: ownBadge?.status === 'PROCESSING',
          quotationPaid: badge?.status === 'PAID',
          quotationProcessing: badge?.status === 'PROCESSING',
          paidOnPeriod: periods.get(row.id)?.status === 'PAID',
        },
        testMode: shown?.testMode ?? false,
        own,
        period: periods.get(row.id) ?? null,
      });
    }
    return out;
  }

  async listItems(
    user: AuthUser,
    rows: readonly ListRow[],
  ): Promise<ProformaListItem[]> {
    const today = companyDay(new Date(), user.company.timezone);
    const money = await this.moneyFor(user.companyId, rows);
    return rows.map((row) =>
      this.toListItem(user, row, money.get(row.id) ?? null, today),
    );
  }

  toListItem(
    user: AuthUser,
    row: ListRow,
    read: MoneyRead | null,
    today: string,
  ): ProformaListItem {
    const money = read?.money ?? NO_MONEY;
    return {
      id: row.id,
      number: row.number,
      state: stateOf(row, money, today),
      testMode: read?.testMode ?? false,
      purpose: row.purpose,
      periodStart: row.periodStart === null ? null : dateOnly(row.periodStart),
      periodEnd: row.periodEnd === null ? null : dateOnly(row.periodEnd),
      billingInterval: row.billingInterval,
      currency: row.currency,
      total: row.total.toFixed(currencyDecimals(row.currency) ?? 2),
      dueOn: dateOnly(row.dueOn),
      paidOn: this.paidOnOf(user, row, read),
      sentAt: row.sentAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      deal: this.dealRef(user, row.deal),
    };
  }

  /** The day money arrived: the mark by hand, else the company day of a counting card payment. */
  private paidOnOf(
    user: AuthUser,
    row: Pick<ListRow, 'paidOn'>,
    read: MoneyRead | null,
  ): string | null {
    if (row.paidOn !== null) return dateOnly(row.paidOn);
    const mode = this.payments.mode;
    const paid = read?.own.find(
      (attempt) => attempt.status === 'PAID' && counts(attempt, mode),
    );
    return paid?.paidAt ? companyDay(paid.paidAt, user.company.timezone) : null;
  }

  dealRef(user: AuthUser, deal: ListRow['deal']): QuotationDealRef {
    return {
      id: deal.id,
      title: deal.title,
      ownerId: deal.ownerId,
      ownerName: deal.owner.name,
      accountId: deal.account.id,
      accountName: deal.account.name,
      archived: deal.archivedAt !== null,
      canOpen:
        hasPermission(user, DEALS, 'view') &&
        isInScope(user, DEALS, deal.ownerId),
    };
  }

  /** The row in the reader's scope, read through `db`. 404 otherwise. */
  async read(
    db: Pick<Prisma.TransactionClient, 'proformaInvoice'>,
    user: AuthUser,
    id: string,
  ): Promise<FullRow> {
    const row = await db.proformaInvoice.findFirst({
      where: { id, ...proformaScope(user) },
      select: FULL,
    });
    if (!row) throw new NotFoundException(MSG_NOT_FOUND);
    return row;
  }

  async detailWithin(
    db: Pick<
      Prisma.TransactionClient,
      'proformaInvoice' | 'service' | 'servicePackage' | 'setting' | 'company'
    >,
    user: AuthUser,
    id: string,
  ): Promise<ProformaDetail> {
    return this.toDetail(db, user, await this.read(db, user, id));
  }

  async toDetail(
    db: Pick<
      Prisma.TransactionClient,
      'service' | 'servicePackage' | 'setting' | 'company'
    >,
    user: AuthUser,
    row: FullRow,
  ): Promise<ProformaDetail> {
    const places = currencyDecimals(row.currency) ?? 2;
    const now = new Date();
    const today = companyDay(now, user.company.timezone);
    const read = (await this.moneyFor(user.companyId, [row])).get(row.id) ?? {
      money: NO_MONEY,
      testMode: false,
      own: [],
      period: null,
    };
    const facts = factsOf(row, read.money, today, now);
    const items = await this.salesLines.lineViews(
      db,
      user.companyId,
      row.items,
      row.currency,
    );
    const bank = await this.settings.companyBank(user.companyId, db);
    const link = row.links[0] ?? null;
    const base = this.toListItem(user, row, read, today);
    const throughQuotation =
      row.purpose === 'FIRST_PAYMENT' &&
      row.quotation !== null &&
      (read.money.quotationPaid || read.money.quotationProcessing);
    return {
      ...base,
      updatedAt: row.updatedAt.toISOString(),
      sending: facts.sending,
      attentionName: row.attentionName,
      note: row.note,
      periodMoney:
        read.period === null
          ? null
          : {
              currency: read.period.currency,
              total: read.period.amount.toFixed(
                currencyDecimals(read.period.currency) ?? 2,
              ),
              paid: read.period.paid.toFixed(
                currencyDecimals(read.period.currency) ?? 2,
              ),
              status: read.period.status,
            },
      linesLocked: row.purpose === 'FIRST_PAYMENT' && row.quotationId !== null,
      items,
      totals: {
        vatRate: row.vatRate.toFixed(2),
        lines: items.map((item) => ({
          net: item.totals.net,
          vat: item.totals.vat,
          total: item.totals.total,
          gross: item.totals.gross,
        })),
        subtotal: row.subtotal.toFixed(places),
        discountTotal: row.discountTotal.toFixed(places),
        vatAmount: row.vatAmount.toFixed(places),
        total: row.total.toFixed(places),
      },
      quotation:
        row.quotation === null
          ? null
          : {
              id: row.quotation.id,
              number: row.quotation.number,
              version: row.quotation.version,
              total: row.quotation.total.toFixed(places),
              canOpen:
                hasPermission(user, QUOTATIONS, 'view') &&
                isInScope(user, QUOTATIONS, row.deal.ownerId),
            },
      createdBy: row.createdBy,
      sentBy: row.sentBy,
      // Frozen false on a system-sent proforma: the automatic email is on the job.
      sentByEmail:
        row.sentByEmail === false &&
        (row.autoProforma ?? row.autoPeriodProforma)?.emailedAt != null
          ? true
          : row.sentByEmail,
      automatic: (() => {
        const job = row.autoProforma ?? row.autoPeriodProforma;
        return job === null
          ? null
          : autoView(job, { hasDraft: row.status === 'DRAFT' });
      })(),
      cancelled:
        row.cancelledAt === null || row.cancelledBy === null
          ? null
          : { at: row.cancelledAt.toISOString(), by: row.cancelledBy },
      paidByHand:
        row.paidOn === null ||
        row.paidMethod === null ||
        row.paidMarkedBy === null
          ? null
          : {
              on: dateOnly(row.paidOn),
              method: row.paidMethod,
              reference: row.paidReference,
              by: row.paidMarkedBy,
            },
      paidThrough:
        throughQuotation && row.quotation !== null
          ? { kind: 'QUOTATION', number: row.quotation.number }
          : null,
      hasBankDetails: bank !== null,
      actions: proformaActions(
        facts,
        {
          edit: hasPermission(user, PermissionModule.PROFORMAS, 'edit'),
          delete: hasPermission(user, PermissionModule.PROFORMAS, 'delete'),
          send: hasPermission(user, PermissionModule.PROFORMAS, 'send'),
          markPaid: hasPermission(user, PermissionModule.BILLING, 'create'),
        },
        { hasLink: link !== null, gateway: this.payments.mode },
      ),
      online: {
        gateway: this.payments.mode,
        link:
          link === null
            ? null
            : {
                url: hasPermission(user, PermissionModule.PROFORMAS, 'send')
                  ? this.links.urlOf(link.id)
                  : null,
                createdAt: link.createdAt.toISOString(),
                firstOpenedAt: link.firstOpenedAt?.toISOString() ?? null,
                allowPayment: link.allowPayment,
              },
        canPayAmount: canPayOnline(row.total, row.currency),
        payments: read.own.map((attempt) => documentPayment(attempt)),
      },
    };
  }
}
