import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PreconditionFailedException,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { ProformaValues } from '../audit/audit.types';
import {
  CatalogUsageRegistry,
  type CatalogUsageCounts,
  type CatalogUsageIds,
} from '../catalog/catalog-usage.registry';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import { addLocalDays, companyDay } from '../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  QUOTATION_NUMBER_ATTEMPTS,
  QUOTATION_NUMBER_MAX,
} from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import {
  describeError,
  describeStorageError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import {
  allocateNumberValue,
  formatNumber,
  peekNumberValue,
  periodOf,
} from '../common/numbering';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import { PrismaService } from '../prisma/prisma.service';
import type { PreviewQuotationTotalsDto } from '../quotations/dto/quotation-fields.dto';
import {
  QuotationSourceService,
  type QuotationSource,
} from '../quotations/quotation-source.service';
import { dateOnly, toDate } from '../sales-documents/dates';
import { sameVersion } from '../sales-documents/if-match';
import {
  quotationTotals,
  type QuotationTotals,
} from '../sales-documents/quotation-totals';
import {
  auditLine,
  storedLine,
  type DraftLine,
} from '../sales-documents/sales-lines';
import { SalesLinesService } from '../sales-documents/sales-lines.service';
import { readStoredFile } from '../sales-documents/stored-read';
import type { QuotationTotalsView } from '../quotations/quotations.types';
import type { SaveProformaSettingsDto } from '../settings/dto/proforma-settings.dto';
import { SettingsService } from '../settings/settings.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../storage/storage.types';
import { StoredContentRegistry } from '../storage/stored-content.registry';
import type { ListProformasDto, ProformaSort } from './dto/list-proformas.dto';
import type {
  CreateProformaDto,
  MarkProformaPaidDto,
  UpdateProformaDto,
} from './dto/proforma-fields.dto';
import {
  ProformaDocumentService,
  proformaFileName,
} from './proforma-document.service';
import { lockDealProformas, lockProformaById } from './proforma-lock';
import {
  dayAfter,
  monthsIn,
  periodEndOf,
  periodsOverlap,
} from './proforma-period';
import {
  LIST,
  NO_MONEY,
  factsOf,
  proformaScope,
  type FullRow,
} from './proforma-rows';
import {
  MSG_DEAL_ARCHIVED,
  MSG_DEAL_LOST,
  MSG_LINES_LOCKED,
  assertCanCancel,
  assertCanClearPaid,
  assertCanEdit,
  assertCanMarkPaid,
  type ProformaFacts,
  type ProformaState,
} from './proforma-status';
import { ProformaViewService } from './proforma-view.service';
import type {
  DealProformas,
  ProformaDetail,
  ProformaListItem,
  ProformaPdf,
  ProformaSettings,
} from './proformas.types';

const MSG_DEAL_NOT_FOUND = 'Deal not found';
const MSG_VERSION_REQUIRED = 'Reload and try again';
const MSG_VERSION = 'This proforma was just changed. Reload and try again';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_PDF_MISSING = 'The PDF could not be found';
const MSG_LOAD_FAILED = 'Failed to load proformas';
const MSG_SAVE_FAILED = 'Failed to save the proforma';
const MSG_SETTINGS_FAILED = 'Failed to load the proforma settings';
const MSG_NUMBER_TAKEN =
  'The next proforma number is already used. Change the numbering in Settings > Proformas';
const MSG_NUMBER_LONG =
  'The proforma number is too long. Shorten the numbering in Settings > Proformas';
export const MSG_PENDING_QUOTATION =
  'This deal has a quotation that is not accepted yet. Record the answer first';
const MSG_NO_QUOTATION_ACCESS = "You can't see this deal's quotation";
const MSG_ONE_TIME = 'This is one-time work, so there is no later period';
const MSG_PERIOD_REQUIRED = 'Choose the first day of the period';
const MSG_PERIOD_NOT_ALLOWED = 'The first payment has no dates';
const MSG_PERIOD_NOT_LATER = 'Only a later period has dates';
const MSG_BAD_DATE = 'Enter a valid date';
const MSG_PAST_DATE = 'Choose today or a later date';
const MSG_PAID_FUTURE = "The day can't be in the future";
const MSG_PAID_OLD = 'Enter a day from the year 2000';

const MODULE = PermissionModule.PROFORMAS;
const DEALS = PermissionModule.DEALS;
const QUOTATIONS = PermissionModule.QUOTATIONS;
const MIN_DAY = '2000-01-01';
const MAX_DAY = '2100-12-31';

export function msgFirstReceived(number: string): string {
  return `The first payment was already received through ${number}`;
}

export function msgFirstConfirming(number: string): string {
  return `The first payment is being confirmed through ${number}`;
}

export function msgHasFirst(number: string): string {
  return `This deal already has a proforma for the first payment (${number})`;
}

export function msgCovers(number: string): string {
  return `A proforma already covers these dates (${number})`;
}

function orderOf(
  sort: ProformaSort,
): Prisma.ProformaInvoiceOrderByWithRelationInput[] {
  switch (sort) {
    case 'number':
      return [{ number: 'asc' }];
    case '-number':
      return [{ number: 'desc' }];
    case 'createdAt':
      return [{ createdAt: 'asc' }];
    case '-createdAt':
      return [{ createdAt: 'desc' }];
    case 'dueOn':
      return [{ dueOn: 'asc' }];
    case '-dueOn':
      return [{ dueOn: 'desc' }];
    case 'sentAt':
      return [{ sentAt: { sort: 'asc', nulls: 'last' } }];
    case '-sentAt':
      return [{ sentAt: { sort: 'desc', nulls: 'last' } }];
    default: {
      const unreachable: never = sort;
      return unreachable;
    }
  }
}

function viewOfTotals(totals: QuotationTotals): QuotationTotalsView {
  return {
    vatRate: totals.vatRate,
    lines: totals.lines.map((line) => ({
      net: line.net,
      vat: line.vat,
      total: line.total,
      gross: line.gross,
    })),
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    vatAmount: totals.vatAmount,
    total: totals.total,
  };
}

export function msgAcceptedOther(number: string): string {
  return `The client accepted ${number}. Delete this draft and make a new proforma`;
}

/** A first-payment draft that no longer matches the deal's quotation: the reason, or null. */
export function firstSourceProblem(
  source: QuotationSource,
  quotationId: string | null,
): string | null {
  if (source.kind === 'PENDING') return MSG_PENDING_QUOTATION;
  if (source.kind === 'ACCEPTED' && source.id !== quotationId) {
    return msgAcceptedOther(source.number);
  }
  return null;
}

/** Why a first payment cannot be asked for (again), in words; null when it can. */
export function firstPaymentBlock(
  source: QuotationSource,
  live: { number: string } | null,
): string | null {
  if (source.kind === 'ACCEPTED' && source.payment !== null) {
    return source.payment.status === 'PAID'
      ? msgFirstReceived(source.number)
      : msgFirstConfirming(source.number);
  }
  return live === null ? null : msgHasFirst(live.number);
}

type LineAmounts = { vatRate: string; net: string; vat: string; total: string };

type Amounts = {
  vatRate: string;
  subtotal: string;
  discountTotal: string;
  vatAmount: string;
  total: string;
  perLine: LineAmounts[];
};

/**
 * Proformas (plan 20). A proforma has no owner of its own: it belongs to its
 * deal's owner, so every read filters on PROFORMAS scope through the deal.
 * Every write locks the deal first, then the deal's proforma rows, so two
 * writes on one deal run one after the other. No email, print or file write
 * happens inside a transaction.
 */
@Injectable()
export class ProformasService implements OnModuleInit {
  private readonly logger = new Logger(ProformasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    private readonly settings: SettingsService,
    private readonly contacts: ContactsService,
    private readonly salesLines: SalesLinesService,
    private readonly quotationSource: QuotationSourceService,
    private readonly catalogUsage: CatalogUsageRegistry,
    private readonly stored: StoredContentRegistry,
    private readonly view: ProformaViewService,
    private readonly document: ProformaDocumentService,
    private readonly payments: OnlinePaymentsService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  onModuleInit(): void {
    this.catalogUsage.register({
      key: 'proformas',
      count: (db, companyId, ids) => this.countCatalogUse(db, companyId, ids),
    });
    // Without this the clean-up job would delete sent PDFs (plan 20, 5.1).
    this.stored.register({
      key: 'proformas',
      isUsed: async (storageKey) =>
        (await this.prisma.proformaInvoice.findFirst({
          where: {
            OR: [{ pdfStorageKey: storageKey }, { htmlStorageKey: storageKey }],
          },
          select: { id: true },
        })) !== null,
    });
  }

  /** Proforma lines per catalog item, every status. */
  private async countCatalogUse(
    db: Prisma.TransactionClient,
    companyId: string,
    ids: CatalogUsageIds,
  ): Promise<CatalogUsageCounts> {
    const services = new Map<string, number>();
    const packages = new Map<string, number>();
    if (ids.serviceIds.length > 0) {
      const rows = await db.proformaItem.groupBy({
        by: ['serviceId'],
        where: { companyId, serviceId: { in: [...ids.serviceIds] } },
        _count: { _all: true },
      });
      for (const row of rows) {
        if (row.serviceId !== null) {
          services.set(row.serviceId, row._count._all);
        }
      }
    }
    if (ids.packageIds.length > 0) {
      const rows = await db.proformaItem.groupBy({
        by: ['packageId'],
        where: { companyId, packageId: { in: [...ids.packageIds] } },
        _count: { _all: true },
      });
      for (const row of rows) {
        if (row.packageId !== null) {
          packages.set(row.packageId, row._count._all);
        }
      }
    }
    return { services, packages };
  }

  // --- reads -----------------------------------------------------------------

  async list(
    user: AuthUser,
    query: ListProformasDto,
  ): Promise<Paginated<ProformaListItem>> {
    try {
      const today = companyDay(new Date(), user.company.timezone);
      const and: Prisma.ProformaInvoiceWhereInput[] = [proformaScope(user)];
      if (query.search) {
        and.push({
          OR: [
            { number: { contains: query.search, mode: 'insensitive' } },
            {
              deal: { title: { contains: query.search, mode: 'insensitive' } },
            },
            {
              deal: {
                account: {
                  name: { contains: query.search, mode: 'insensitive' },
                },
              },
            },
          ],
        });
      }
      if (query.states && query.states.length > 0) {
        and.push({
          OR: query.states.map((state) => this.stateWhere(state, today)),
        });
      }
      if (query.ownerIds && query.ownerIds.length > 0) {
        and.push({ deal: { ownerId: { in: query.ownerIds } } });
      }
      const where: Prisma.ProformaInvoiceWhereInput = { AND: and };
      const [total, rows] = await Promise.all([
        this.prisma.proformaInvoice.count({ where }),
        this.prisma.proformaInvoice.findMany({
          where,
          orderBy: [...orderOf(query.sort), { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: LIST,
        }),
      ]);
      return {
        items: await this.view.listItems(user, rows),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * The where-fragment of one state (plan 20, 5.7). Paid and confirming
   * include a first payment taken through the accepted quotation; the
   * test-payment rule stays in `OnlinePaymentsService`.
   */
  private stateWhere(
    state: ProformaState,
    today: string,
  ): Prisma.ProformaInvoiceWhereInput {
    const quotationPaid: Prisma.ProformaInvoiceWhereInput = {
      purpose: 'FIRST_PAYMENT',
      quotation: { onlinePayments: { some: this.payments.paidWhere() } },
    };
    const quotationProcessing: Prisma.ProformaInvoiceWhereInput = {
      purpose: 'FIRST_PAYMENT',
      quotation: { onlinePayments: { some: this.payments.processingWhere() } },
    };
    const paid: Prisma.ProformaInvoiceWhereInput = {
      OR: [{ paidOn: { not: null } }, quotationPaid],
    };
    const open: Prisma.ProformaInvoiceWhereInput[] = [
      { status: 'SENT' },
      { NOT: paid },
      { NOT: quotationProcessing },
    ];
    switch (state) {
      case 'DRAFT':
        return { status: 'DRAFT' };
      case 'CANCELLED':
        return { status: 'CANCELLED' };
      case 'PAID':
        return { AND: [{ status: 'SENT' }, paid] };
      case 'PROCESSING':
        return {
          AND: [{ status: 'SENT' }, { NOT: paid }, quotationProcessing],
        };
      case 'OVERDUE':
        return { AND: [...open, { dueOn: { lt: toDate(today) } }] };
      case 'DUE':
        return { AND: [...open, { dueOn: { gte: toDate(today) } }] };
      default: {
        const unreachable: never = state;
        return unreachable;
      }
    }
  }

  async get(user: AuthUser, id: string): Promise<ProformaDetail> {
    try {
      return await this.view.detailWithin(this.prisma, user, id);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  /** The same maths as a save, at the current rate; nothing is written. */
  async previewTotals(
    user: AuthUser,
    dto: PreviewQuotationTotalsDto,
  ): Promise<QuotationTotalsView> {
    try {
      const rate = await this.settings.vatRate(user.companyId);
      return viewOfTotals(
        quotationTotals(
          dto.lines.map((line) => ({
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            vatMode: line.vatMode,
            ...(line.discount === undefined ? {} : { discount: line.discount }),
          })),
          rate,
          dto.currency,
        ),
      );
    } catch (error) {
      throw this.fail('previewTotals', error, MSG_LOAD_FAILED);
    }
  }

  /** A draft renders on the fly with a DRAFT mark; any other status streams the stored file. */
  async pdfOf(user: AuthUser, id: string): Promise<ProformaPdf> {
    try {
      const row = await this.view.read(this.prisma, user, id);
      const filename = proformaFileName(row.number);
      this.logger.log(`[proformas:pdf] actor=${user.id} proforma=${id}`);
      if (row.status === 'DRAFT') {
        const { pdf } = await this.document.render(user, row, true);
        return { content: pdf, filename };
      }
      if (row.pdfStorageKey === null) {
        this.logger.error(`[proformas:pdf] no stored pdf proforma=${id}`);
        throw new InternalServerErrorException(MSG_PDF_MISSING);
      }
      try {
        return {
          content: await readStoredFile(this.storage, row.pdfStorageKey),
          filename,
        };
      } catch (error) {
        this.logger.error(
          `[proformas:pdf] stored pdf unreadable proforma=${id}: ${describeStorageError(error)}`,
        );
        throw new InternalServerErrorException(MSG_PDF_MISSING);
      }
    } catch (error) {
      throw this.fail('pdf', error, MSG_LOAD_FAILED);
    }
  }

  async listForDeal(user: AuthUser, dealId: string): Promise<DealProformas> {
    try {
      const deal = await this.deals.quotationDealRead(user, dealId, MODULE);
      if (deal === null) throw new NotFoundException(MSG_DEAL_NOT_FOUND);
      const rows = await this.prisma.proformaInvoice.findMany({
        where: { ...proformaScope(user), dealId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: LIST,
      });
      const source = await this.quotationSource.forDeal(
        this.prisma,
        user.companyId,
        dealId,
      );
      const live = rows.filter(
        (row) => row.status === 'DRAFT' || row.status === 'SENT',
      );
      const liveFirst = live.find((row) => row.purpose === 'FIRST_PAYMENT');
      const billingInterval =
        source.kind === 'ACCEPTED'
          ? source.billingInterval
          : deal.billingInterval;
      const currency =
        source.kind === 'ACCEPTED' ? source.currency : deal.currency;
      const mayCreate =
        hasPermission(user, MODULE, 'create') &&
        hasPermission(user, DEALS, 'view') &&
        isInScope(user, DEALS, deal.ownerId);
      const quotationVisible =
        hasPermission(user, QUOTATIONS, 'view') &&
        isInScope(user, QUOTATIONS, deal.ownerId);
      let reason: string | null = null;
      if (deal.archived) reason = MSG_DEAL_ARCHIVED;
      else if (deal.stageType === 'LOST') reason = MSG_DEAL_LOST;
      else if (source.kind === 'PENDING') reason = MSG_PENDING_QUOTATION;
      else if (source.kind === 'ACCEPTED' && !quotationVisible) {
        reason = MSG_NO_QUOTATION_ACCESS;
      }
      const allowed = mayCreate && reason === null;
      const shownReason = mayCreate ? reason : null;
      const firstBlock = firstPaymentBlock(source, liveFirst ?? null);
      const lastLater = live
        .flatMap((row) =>
          row.purpose === 'LATER_PERIOD' && row.periodEnd !== null
            ? [dateOnly(row.periodEnd)]
            : [],
        )
        .sort()
        .pop();
      const laterReason =
        monthsIn(billingInterval) === null ? MSG_ONE_TIME : null;
      const paidByHand = rows.find(
        (row) =>
          row.purpose === 'FIRST_PAYMENT' &&
          row.status === 'SENT' &&
          row.paidOn !== null,
      );
      let arrived: string | null = null;
      if (source.kind === 'ACCEPTED' && source.payment?.paidAt) {
        arrived = companyDay(source.payment.paidAt, user.company.timezone);
      } else if (paidByHand?.paidOn) {
        arrived = dateOnly(paidByHand.paidOn);
      }
      return {
        items: await this.view.listItems(user, rows),
        create: {
          allowed,
          reason: shownReason,
          source:
            source.kind === 'ACCEPTED' && quotationVisible
              ? {
                  kind: 'QUOTATION',
                  number: source.number,
                  version: source.version,
                }
              : { kind: 'DEAL' },
          billingInterval,
          currency,
          first: {
            available: allowed && firstBlock === null,
            reason: mayCreate ? (reason ?? firstBlock) : null,
          },
          later: {
            available: allowed && laterReason === null,
            reason: mayCreate ? (reason ?? laterReason) : null,
            suggestedStart:
              lastLater === undefined ? null : dayAfter(lastLater),
          },
          firstPaidOn: quotationVisible ? arrived : null,
        },
      };
    } catch (error) {
      throw this.fail('listForDeal', error, MSG_LOAD_FAILED);
    }
  }

  // --- settings --------------------------------------------------------------

  async getSettings(user: AuthUser): Promise<ProformaSettings> {
    try {
      return await this.withNextNumber(
        user,
        await this.settings.getProformaSettings(user),
      );
    } catch (error) {
      throw this.fail('getSettings', error, MSG_SETTINGS_FAILED);
    }
  }

  async saveSettings(
    user: AuthUser,
    dto: SaveProformaSettingsDto,
  ): Promise<ProformaSettings> {
    try {
      return await this.withNextNumber(
        user,
        await this.settings.saveProformaSettings(user, dto),
      );
    } catch (error) {
      throw this.fail('saveSettings', error, MSG_SETTINGS_FAILED);
    }
  }

  private async withNextNumber(
    user: AuthUser,
    read: Omit<ProformaSettings, 'nextNumber' | 'nextSequence'>,
  ): Promise<ProformaSettings> {
    const now = new Date();
    const period = periodOf(now, user.company.timezone, read.resetEvery);
    const value = await peekNumberValue(
      this.prisma,
      user.companyId,
      period,
      'PROFORMA',
    );
    return {
      ...read,
      nextSequence: value,
      nextNumber: formatNumber(
        {
          pattern: read.numberPattern,
          prefix: read.prefix,
          digits: read.sequenceDigits,
        },
        companyDay(now, user.company.timezone),
        value,
      ),
    };
  }

  // --- create ----------------------------------------------------------------

  async create(
    user: AuthUser,
    dealId: string,
    dto: CreateProformaDto,
  ): Promise<ProformaDetail> {
    try {
      const detail = await this.write((tx) =>
        this.createWithin(tx, user, dealId, dto),
      );
      this.logger.log(
        `[proformas:create] actor=${user.id} proforma=${detail.id}`,
      );
      return detail;
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  private async createWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dealId: string,
    dto: CreateProformaDto,
  ): Promise<ProformaDetail> {
    const companyId = user.companyId;
    const later = dto.purpose === 'LATER_PERIOD';
    if (later && dto.periodStart === undefined) {
      throw fieldError('periodStart', MSG_PERIOD_REQUIRED);
    }
    if (!later && dto.periodStart !== undefined) {
      throw fieldError('periodStart', MSG_PERIOD_NOT_ALLOWED);
    }
    if (
      dto.periodStart !== undefined &&
      (dto.periodStart < MIN_DAY || dto.periodStart > MAX_DAY)
    ) {
      throw fieldError('periodStart', MSG_BAD_DATE);
    }

    const deal = await this.deals.lockForQuotation(tx, user, dealId, MODULE);
    if (deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
    if (deal.stageType === 'LOST') throw new ConflictException(MSG_DEAL_LOST);
    await lockDealProformas(tx, companyId, dealId);
    const source = await this.quotationSource.forDeal(tx, companyId, dealId);
    if (source.kind === 'PENDING') {
      throw new ConflictException(MSG_PENDING_QUOTATION);
    }
    if (
      source.kind === 'ACCEPTED' &&
      !(
        hasPermission(user, QUOTATIONS, 'view') &&
        isInScope(user, QUOTATIONS, deal.ownerId)
      )
    ) {
      throw new ForbiddenException(MSG_NO_QUOTATION_ACCESS);
    }
    const currency =
      source.kind === 'ACCEPTED' ? source.currency : deal.currency;
    const billingInterval =
      source.kind === 'ACCEPTED'
        ? source.billingInterval
        : deal.billingInterval;

    let periodStart: string | null = null;
    let periodEnd: string | null = null;
    if (later) {
      if (monthsIn(billingInterval) === null) {
        throw new ConflictException(MSG_ONE_TIME);
      }
      periodStart = dto.periodStart ?? null;
      periodEnd =
        periodStart === null ? null : periodEndOf(periodStart, billingInterval);
      if (periodStart === null || periodEnd === null) {
        throw fieldError('periodStart', MSG_BAD_DATE);
      }
      await this.assertNoOverlap(tx, companyId, dealId, null, {
        start: periodStart,
        end: periodEnd,
      });
    } else {
      const liveFirst = await tx.proformaInvoice.findFirst({
        where: {
          companyId,
          dealId,
          purpose: 'FIRST_PAYMENT',
          status: { in: ['DRAFT', 'SENT'] },
        },
        select: { number: true },
      });
      const block = firstPaymentBlock(source, liveFirst);
      if (block !== null) throw new ConflictException(block);
    }

    const [setting, rate] = await Promise.all([
      this.settings.proformaSettings(companyId, tx),
      this.settings.vatRate(companyId, tx),
    ]);
    const now = new Date();
    const today = companyDay(now, user.company.timezone);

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

    const attentionName =
      source.kind === 'ACCEPTED'
        ? source.attentionName
        : deal.primaryContactId === null
          ? null
          : await this.contacts.visibleName(user, deal.primaryContactId);
    const number = await this.takeNumber(tx, user, setting, now);
    const dueOn = addLocalDays(today, setting.dueDays);
    const created = await tx.proformaInvoice.create({
      data: {
        companyId,
        dealId,
        quotationId: source.kind === 'ACCEPTED' ? source.id : null,
        number,
        purpose: dto.purpose,
        periodStart: periodStart === null ? null : toDate(periodStart),
        periodEnd: periodEnd === null ? null : toDate(periodEnd),
        currency,
        billingInterval,
        dueOn: toDate(dueOn),
        attentionName,
        vatRate: amounts.vatRate,
        subtotal: amounts.subtotal,
        discountTotal: amounts.discountTotal,
        vatAmount: amounts.vatAmount,
        total: amounts.total,
        createdById: user.id,
      },
      select: { id: true },
    });
    await this.insertItems(tx, companyId, created.id, lines, amounts.perLine);
    await this.audit.record(tx, user, [
      {
        action: 'proforma.created',
        entityId: created.id,
        after: {
          number,
          purpose: dto.purpose,
          periodStart,
          periodEnd,
          dueOn,
          currency,
          total: amounts.total,
          lines: lines.map(auditLine),
        },
      },
    ]);
    return this.view.detailWithin(tx, user, created.id);
  }

  /**
   * The next free number: one counter per company and period, own to
   * proformas. A value whose number is already used is skipped; a deleted
   * draft leaves a gap and numbers are never reused.
   */
  private async takeNumber(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    setting: {
      prefix: string;
      numberPattern: string;
      sequenceDigits: number;
      resetEvery: 'YEAR' | 'MONTH' | 'NEVER';
    },
    now: Date,
  ): Promise<string> {
    const companyId = user.companyId;
    const day = companyDay(now, user.company.timezone);
    const period = periodOf(now, user.company.timezone, setting.resetEvery);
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
        throw new ConflictException(MSG_NUMBER_LONG);
      }
      const taken = await tx.proformaInvoice.findFirst({
        where: { companyId, number: candidate },
        select: { id: true },
      });
      if (taken === null) return candidate;
    }
    throw new ConflictException(MSG_NUMBER_TAKEN);
  }

  /** Later periods of one deal may not overlap a live one (plan 20, 5.2). */
  private async assertNoOverlap(
    tx: Prisma.TransactionClient,
    companyId: string,
    dealId: string,
    exceptId: string | null,
    period: { start: string; end: string },
  ): Promise<void> {
    const others = await tx.proformaInvoice.findMany({
      where: {
        companyId,
        dealId,
        purpose: 'LATER_PERIOD',
        status: { in: ['DRAFT', 'SENT'] },
        ...(exceptId === null ? {} : { id: { not: exceptId } }),
      },
      select: { number: true, periodStart: true, periodEnd: true },
    });
    for (const other of others) {
      if (other.periodStart === null || other.periodEnd === null) continue;
      if (
        periodsOverlap(period, {
          start: dateOnly(other.periodStart),
          end: dateOnly(other.periodEnd),
        })
      ) {
        throw new ConflictException(msgCovers(other.number));
      }
    }
  }

  // --- update and delete -----------------------------------------------------

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateProformaDto,
    ifMatch: string | undefined,
  ): Promise<ProformaDetail> {
    if (ifMatch === undefined) {
      throw new HttpException(
        MSG_VERSION_REQUIRED,
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    try {
      const detail = await this.write((tx) =>
        this.updateWithin(tx, user, id, dto, ifMatch),
      );
      this.logger.log(`[proformas:update] actor=${user.id} proforma=${id}`);
      return detail;
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  private async updateWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    dto: UpdateProformaDto,
    ifMatch: string,
  ): Promise<ProformaDetail> {
    const companyId = user.companyId;
    const { row } = await lockProformaById(tx, this.deals, user, id);
    if (!sameVersion(ifMatch, row.updatedAt)) {
      throw new PreconditionFailedException(MSG_VERSION);
    }
    const today = companyDay(new Date(), user.company.timezone);
    assertCanEdit(await this.factsOfRow(user, row));
    const linesLocked =
      row.purpose === 'FIRST_PAYMENT' && row.quotationId !== null;
    if (dto.items !== undefined && linesLocked) {
      throw new ConflictException(MSG_LINES_LOCKED);
    }
    if (dto.periodStart !== undefined && row.purpose !== 'LATER_PERIOD') {
      throw fieldError('periodStart', MSG_PERIOD_NOT_LATER);
    }
    if (
      dto.dueOn !== undefined &&
      dto.dueOn !== dateOnly(row.dueOn) &&
      (dto.dueOn < today || dto.dueOn > MAX_DAY)
    ) {
      throw fieldError('dueOn', MSG_PAST_DATE);
    }

    const oldStart =
      row.periodStart === null ? null : dateOnly(row.periodStart);
    const oldEnd = row.periodEnd === null ? null : dateOnly(row.periodEnd);
    let periodStart = oldStart;
    let periodEnd = oldEnd;
    if (dto.periodStart !== undefined && dto.periodStart !== oldStart) {
      if (dto.periodStart < MIN_DAY || dto.periodStart > MAX_DAY) {
        throw fieldError('periodStart', MSG_BAD_DATE);
      }
      const end = periodEndOf(dto.periodStart, row.billingInterval);
      if (end === null) throw fieldError('periodStart', MSG_BAD_DATE);
      await this.assertNoOverlap(tx, companyId, row.dealId, row.id, {
        start: dto.periodStart,
        end,
      });
      periodStart = dto.periodStart;
      periodEnd = end;
    }

    const oldLines = row.items.map(storedLine);
    const lines =
      dto.items === undefined
        ? oldLines
        : await this.salesLines.resolveLines(tx, user, row.items, dto.items);
    // The accepted quotation's figures stay as they are; other drafts follow today's rate.
    let amounts: Amounts | null = null;
    if (!linesLocked) {
      const rate = await this.settings.vatRate(companyId, tx);
      amounts = amountsOf(quotationTotals(lines, rate, row.currency));
    }
    const dueOn = dto.dueOn ?? dateOnly(row.dueOn);
    const attentionName =
      dto.attentionName === undefined ? row.attentionName : dto.attentionName;
    const note = dto.note === undefined ? row.note : dto.note;

    if (amounts !== null) {
      await tx.proformaItem.deleteMany({ where: { proformaId: id } });
      await this.insertItems(tx, companyId, id, lines, amounts.perLine);
    }
    await tx.proformaInvoice.update({
      where: { id },
      data: {
        periodStart: periodStart === null ? null : toDate(periodStart),
        periodEnd: periodEnd === null ? null : toDate(periodEnd),
        dueOn: toDate(dueOn),
        attentionName,
        note,
        ...(amounts === null
          ? {}
          : {
              vatRate: amounts.vatRate,
              subtotal: amounts.subtotal,
              discountTotal: amounts.discountTotal,
              vatAmount: amounts.vatAmount,
              total: amounts.total,
            }),
      },
      select: { id: true },
    });

    const before: Partial<ProformaValues> = {};
    const after: Partial<ProformaValues> = {};
    const noteChange = <K extends keyof ProformaValues>(
      key: K,
      from: ProformaValues[K],
      to: ProformaValues[K],
    ): void => {
      if (JSON.stringify(from) === JSON.stringify(to)) return;
      before[key] = from;
      after[key] = to;
    };
    noteChange('periodStart', oldStart, periodStart);
    noteChange('periodEnd', oldEnd, periodEnd);
    noteChange('dueOn', dateOnly(row.dueOn), dueOn);
    noteChange('lines', oldLines.map(auditLine), lines.map(auditLine));
    if (amounts !== null) {
      noteChange('total', row.total.toFixed(2), amounts.total);
    }
    if (Object.keys(after).length > 0) {
      await this.audit.record(tx, user, [
        { action: 'proforma.updated', entityId: id, before, after },
      ]);
    }
    return this.view.detailWithin(tx, user, id);
  }

  async remove(user: AuthUser, id: string): Promise<{ id: string }> {
    try {
      await this.write(async (tx) => {
        const { row } = await lockProformaById(tx, this.deals, user, id);
        assertCanEdit(await this.factsOfRow(user, row));
        await tx.proformaInvoice.delete({ where: { id } });
        await this.audit.record(tx, user, [
          {
            action: 'proforma.deleted',
            entityId: id,
            before: {
              number: row.number,
              purpose: row.purpose,
              total: row.total.toFixed(2),
            },
          },
        ]);
      });
      this.logger.log(`[proformas:delete] actor=${user.id} proforma=${id}`);
      return { id };
    } catch (error) {
      throw this.fail('delete', error, MSG_SAVE_FAILED);
    }
  }

  // --- cancel and paid by hand -----------------------------------------------

  async cancel(user: AuthUser, id: string): Promise<ProformaDetail> {
    try {
      const detail = await this.write(async (tx) => {
        const { row } = await lockProformaById(tx, this.deals, user, id);
        assertCanCancel(await this.factsOfRow(user, row));
        const written = await tx.proformaInvoice.updateMany({
          where: { id, status: 'SENT', paidOn: null },
          data: {
            status: 'CANCELLED',
            cancelledAt: new Date(),
            cancelledById: user.id,
          },
        });
        if (written.count !== 1) throw new ConflictException(MSG_VERSION);
        await this.audit.record(tx, user, [
          { action: 'proforma.cancelled', entityId: id },
        ]);
        return this.view.detailWithin(tx, user, id);
      });
      this.logger.log(`[proformas:cancel] actor=${user.id} proforma=${id}`);
      return detail;
    } catch (error) {
      throw this.fail('cancel', error, MSG_SAVE_FAILED);
    }
  }

  async markPaid(
    user: AuthUser,
    id: string,
    dto: MarkProformaPaidDto,
  ): Promise<ProformaDetail> {
    this.assertMayHandleMoney(user);
    try {
      const today = companyDay(new Date(), user.company.timezone);
      if (dto.paidOn > today) throw fieldError('paidOn', MSG_PAID_FUTURE);
      if (dto.paidOn < MIN_DAY) throw fieldError('paidOn', MSG_PAID_OLD);
      const detail = await this.write(async (tx) => {
        const { row } = await lockProformaById(tx, this.deals, user, id);
        assertCanMarkPaid(await this.factsOfRow(user, row));
        await this.assertFirstNotPaidElsewhere(tx, user.companyId, row);
        const reference = dto.reference ?? null;
        const written = await tx.proformaInvoice.updateMany({
          where: { id, status: 'SENT', paidOn: null },
          data: {
            paidOn: toDate(dto.paidOn),
            paidMethod: dto.method,
            paidReference: reference,
            paidMarkedById: user.id,
            paidMarkedAt: new Date(),
          },
        });
        if (written.count !== 1) throw new ConflictException(MSG_VERSION);
        await this.audit.record(tx, user, [
          {
            action: 'proforma.paid_by_hand',
            entityId: id,
            after: { paidOn: dto.paidOn, method: dto.method, reference },
          },
        ]);
        return this.view.detailWithin(tx, user, id);
      });
      this.logger.log(`[proformas:markPaid] actor=${user.id} proforma=${id}`);
      return detail;
    } catch (error) {
      throw this.fail('markPaid', error, MSG_SAVE_FAILED);
    }
  }

  async clearPaid(user: AuthUser, id: string): Promise<ProformaDetail> {
    this.assertMayHandleMoney(user);
    try {
      const detail = await this.write(async (tx) => {
        const { row } = await lockProformaById(tx, this.deals, user, id);
        assertCanClearPaid(await this.factsOfRow(user, row));
        if (row.paidOn === null || row.paidMethod === null) {
          throw new ConflictException(MSG_VERSION);
        }
        const written = await tx.proformaInvoice.updateMany({
          where: { id, status: 'SENT', paidOn: { not: null } },
          data: {
            paidOn: null,
            paidMethod: null,
            paidReference: null,
            paidMarkedById: null,
            paidMarkedAt: null,
          },
        });
        if (written.count !== 1) throw new ConflictException(MSG_VERSION);
        await this.audit.record(tx, user, [
          {
            action: 'proforma.paid_mark_cleared',
            entityId: id,
            before: {
              paidOn: dateOnly(row.paidOn),
              method: row.paidMethod,
              reference: row.paidReference,
            },
          },
        ]);
        return this.view.detailWithin(tx, user, id);
      });
      this.logger.log(`[proformas:clearPaid] actor=${user.id} proforma=${id}`);
      return detail;
    } catch (error) {
      throw this.fail('clearPaid', error, MSG_SAVE_FAILED);
    }
  }

  /** The paid-by-hand routes also need PROFORMAS view: the row is read in that scope. */
  private assertMayHandleMoney(user: AuthUser): void {
    if (!hasPermission(user, MODULE, 'view')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
  }

  /**
   * Part A guard (plan 20, 5.9): a first payment already taken through the
   * accepted quotation's own link cannot also be marked paid here.
   */
  private async assertFirstNotPaidElsewhere(
    tx: Prisma.TransactionClient,
    companyId: string,
    row: Pick<FullRow, 'purpose' | 'dealId'>,
  ): Promise<void> {
    if (row.purpose !== 'FIRST_PAYMENT') return;
    const source = await this.quotationSource.forDeal(
      tx,
      companyId,
      row.dealId,
    );
    if (source.kind === 'ACCEPTED' && source.payment !== null) {
      throw new ConflictException(
        source.payment.status === 'PAID'
          ? msgFirstReceived(source.number)
          : msgFirstConfirming(source.number),
      );
    }
  }

  private async factsOfRow(
    user: AuthUser,
    row: FullRow,
  ): Promise<ProformaFacts & { dueOn: string }> {
    const now = new Date();
    const read = (await this.view.moneyFor(user.companyId, [row])).get(row.id);
    return {
      ...factsOf(
        row,
        read?.money ?? NO_MONEY,
        companyDay(now, user.company.timezone),
        now,
      ),
      dueOn: dateOnly(row.dueOn),
    };
  }

  // --- helpers ---------------------------------------------------------------

  private async insertItems(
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

  /** One transaction; once more after a deadlock. */
  private async write<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    }
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      const targets = p2002Targets(error).join(',');
      if (targets.includes('one_first')) {
        return new ConflictException(
          'This deal already has a proforma for the first payment',
        );
      }
      if (targets.includes('one_per_period')) {
        return new ConflictException('A proforma already covers these dates');
      }
      return new ConflictException(MSG_BUSY);
    }
    if (isDeadlock(error)) return new ConflictException(MSG_BUSY);
    this.logger.error(`[proformas:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}

function amountsOf(totals: QuotationTotals): Amounts {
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
