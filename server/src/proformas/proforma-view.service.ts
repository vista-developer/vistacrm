import { Injectable, NotFoundException } from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import { companyDay } from '../common/company-time';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import { badgeOf } from '../online-payments/payment-views';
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
import { proformaActions, type MoneyFacts } from './proforma-status';
import type { ProformaDetail, ProformaListItem } from './proformas.types';

const MSG_NOT_FOUND = 'Proforma not found';
const DEALS = PermissionModule.DEALS;
const QUOTATIONS = PermissionModule.QUOTATIONS;

/** What the money of one proforma says, with the quotation it came through. */
type MoneyRead = { money: MoneyFacts; testMode: boolean };

/**
 * Reads of proformas for people (plan 20, 4.5): list items, the detail and the
 * payment facts behind the state. No writes and no locks. In Part A the only
 * money besides the paid-by-hand mark is the accepted quotation's own online
 * payment of a first payment.
 */
@Injectable()
export class ProformaViewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salesLines: SalesLinesService,
    private readonly payments: OnlinePaymentsService,
    private readonly settings: SettingsService,
  ) {}

  /** One query for the whole page: the quotation payments behind first-payment rows. */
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
    const attempts = await this.payments.rowsFor(companyId, quotationIds);
    for (const row of rows) {
      const badge =
        row.purpose === 'FIRST_PAYMENT' && row.quotationId !== null
          ? badgeOf(attempts.get(row.quotationId) ?? [], this.payments.mode)
          : null;
      out.set(row.id, {
        money: {
          ...NO_MONEY,
          quotationPaid: badge?.status === 'PAID',
          quotationProcessing: badge?.status === 'PROCESSING',
        },
        testMode: badge?.testMode ?? false,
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
      paidOn: row.paidOn === null ? null : dateOnly(row.paidOn),
      sentAt: row.sentAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      deal: this.dealRef(user, row.deal),
    };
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
    };
    const facts = factsOf(row, read.money, today, now);
    const items = await this.salesLines.lineViews(
      db,
      user.companyId,
      row.items,
      row.currency,
    );
    const bank = await this.settings.companyBank(user.companyId, db);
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
      sentByEmail: row.sentByEmail,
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
      actions: proformaActions(facts, {
        edit: hasPermission(user, PermissionModule.PROFORMAS, 'edit'),
        delete: hasPermission(user, PermissionModule.PROFORMAS, 'delete'),
        send: hasPermission(user, PermissionModule.PROFORMAS, 'send'),
        markPaid: hasPermission(user, PermissionModule.BILLING, 'create'),
      }),
      online: { gateway: 'OFF', link: null, payments: [] },
    };
  }
}
