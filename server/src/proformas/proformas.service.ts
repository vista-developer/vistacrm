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
import { mergeById, type SearchCandidate } from '../common/types/search';
import { isInScope, ownerScope } from '../common/authorization/owner-scope';
import { companyDay } from '../common/company-time';
import { DEFAULT_TX_OPTIONS, SEARCH_CANDIDATES } from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import {
  describeError,
  describeStorageError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import { formatNumber, peekNumberValue, periodOf } from '../common/numbering';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { BillingMoneyRegistry } from '../online-payments/billing-money.registry';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import type { FirstPaymentState } from '../online-payments/online-payments.types';
import { sortInWords } from '../common/export/export-about';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import { UsersService } from '../users/users.service';
import type { ExportProformasDto } from './dto/export-proformas.dto';
import {
  describeProformaFilters,
  PROFORMA_EXPORT_SPEC,
} from './proforma-export.columns';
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
import { auditLine, storedLine } from '../sales-documents/sales-lines';
import { SalesLinesService } from '../sales-documents/sales-lines.service';
import { readStoredFile } from '../sales-documents/stored-read';
import type { QuotationTotalsView } from '../quotations/quotations.types';
import type { SavePeriodProformaSettingsDto } from '../settings/dto/period-proforma-settings.dto';
import type { SaveProformaSettingsDto } from '../settings/dto/proforma-settings.dto';
import type { PeriodProformaSettingsRead } from '../settings/settings.types';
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
  UpdateProformaLinkDto,
} from './dto/proforma-fields.dto';
import { autoView, type AutoProformaViewData } from './auto-proforma-rules';
import { takeOverJob } from './auto-proforma-takeover';
import { actorOf } from './proforma-actor';
import {
  ProformaDocumentService,
  proformaFileName,
} from './proforma-document.service';
import { lockDealProformas, lockProformaById } from './proforma-lock';
import {
  ProformaMakerService,
  amountsOf,
  type Amounts,
} from './proforma-maker.service';
import {
  dayAfter,
  monthsIn,
  periodEndOf,
  periodsOverlap,
} from './proforma-period';
import {
  FULL,
  LIST,
  NO_MONEY,
  factsOf,
  proformaScope,
  stateOf,
  type FullRow,
} from './proforma-rows';
import {
  MSG_CONFIRMING,
  MSG_DEAL_ARCHIVED,
  MSG_DEAL_LOST,
  MSG_LINES_LOCKED,
  MSG_PAID,
  assertCanCancel,
  assertCanClearPaid,
  assertCanEdit,
  assertCanMarkPaid,
  type ProformaFacts,
  type ProformaState,
} from './proforma-status';
import { ProformaLinksService } from './online/proforma-links.service';
import { ProformaViewService } from './proforma-view.service';
import type {
  CycleProforma,
  DealProformas,
  FirstPaymentFacts,
  LiveFirstProforma,
  ProformaDetail,
  ProformaListItem,
  ProformaPdf,
  ProformaSettings,
} from './proformas.types';

const MSG_DEAL_NOT_FOUND = 'Deal not found';
const MSG_NOT_FOUND = 'Proforma not found';
const MSG_VERSION_REQUIRED = 'Reload and try again';
const MSG_VERSION = 'This proforma was just changed. Reload and try again';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_PDF_MISSING = 'The PDF could not be found';
const MSG_LOAD_FAILED = 'Failed to load proformas';
const MSG_SAVE_FAILED = 'Failed to save the proforma';
const MSG_SETTINGS_FAILED = 'Failed to load the proforma settings';
const MSG_PERIOD_HAS_PAYMENTS =
  'This period already has payments. Record the rest in Billing';
const MSG_MARK_CLEARED = 'Paid mark cleared';
const MSG_STRIPE_OPEN =
  'The client has the payment page open and it could not be closed. Try again in a minute';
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

/**
 * Why a first payment cannot be asked for (again), in words; null when it
 * can. `state` is the deal's first payment from every place it can arrive.
 */
export function firstPaymentBlock(
  state: Pick<FirstPaymentState, 'state' | 'number'>,
  live: { number: string } | null,
): string | null {
  if (state.state === 'PAID') return msgFirstReceived(state.number ?? '');
  if (state.state === 'PROCESSING') {
    return msgFirstConfirming(state.number ?? '');
  }
  return live === null ? null : msgHasFirst(live.number);
}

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
    private readonly maker: ProformaMakerService,
    private readonly links: ProformaLinksService,
    private readonly billingMoney: BillingMoneyRegistry,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly users: UsersService,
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

  /** The list's scope, filters and search: one code path for the list and its export. */
  private listWhere(
    user: AuthUser,
    query: ListProformasDto,
  ): Prisma.ProformaInvoiceWhereInput {
    const today = companyDay(new Date(), user.company.timezone);
    const and: Prisma.ProformaInvoiceWhereInput[] = [proformaScope(user)];
    if (query.search) {
      and.push({
        OR: [
          { number: { contains: query.search, mode: 'insensitive' } },
          {
            deal: { title: { contains: query.search, mode: 'insensitive' } },
          },
          ...this.visibleCompanyNameClause(user, query.search),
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
    return { AND: and };
  }

  async list(
    user: AuthUser,
    query: ListProformasDto,
  ): Promise<Paginated<ProformaListItem>> {
    try {
      const where = this.listWhere(user, query);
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

  // --- export (plan 27, B2) ---------------------------------------------------

  async exportCount(
    user: AuthUser,
    query: ExportProformasDto,
  ): Promise<ExportCount> {
    assertCanExport(user, MODULE);
    const where = this.listWhere(user, query);
    return countExport(
      { logger: this.logger },
      user,
      PROFORMA_EXPORT_SPEC,
      () => this.prisma.proformaInvoice.count({ where }),
    );
  }

  async exportFile(
    user: AuthUser,
    query: ExportProformasDto,
  ): Promise<ExportFile> {
    assertCanExport(user, MODULE);
    const where = this.listWhere(user, query);
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: PROFORMA_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.proformaInvoice.count({ where }),
          page: async (db, skip, take) => {
            const rows = await db.proformaInvoice.findMany({
              where,
              orderBy: [...orderOf(query.sort), { id: 'asc' }],
              skip,
              take,
              select: LIST,
            });
            return this.view.listItems(user, rows);
          },
        },
        describeFilters: () =>
          describeProformaFilters(query, {
            users: (ids) => this.users.namesByIds(user, MODULE, ids),
          }),
        search: query.search ?? null,
        sortedBy: sortInWords(query.sort),
      },
    );
  }

  /**
   * The dashboard's proforma figure (plan 26 A2): proformas in the list's
   * `DRAFT` state, in proforma scope, so it equals `/proformas?status=DRAFT`.
   */
  async dashboardCounts(user: AuthUser): Promise<{ drafts: number }> {
    try {
      const today = companyDay(new Date(), user.company.timezone);
      const drafts = await this.prisma.proformaInvoice.count({
        where: { AND: [proformaScope(user), this.stateWhere('DRAFT', today)] },
      });
      return { drafts };
    } catch (error) {
      throw this.fail('dashboardCounts', error, MSG_LOAD_FAILED);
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
      OR: [
        {
          purpose: 'FIRST_PAYMENT',
          quotation: {
            onlinePayments: { some: this.payments.processingWhere() },
          },
        },
        { onlinePayments: { some: this.payments.processingWhere() } },
      ],
    };
    const paid: Prisma.ProformaInvoiceWhereInput = {
      OR: [
        { paidOn: { not: null } },
        { billingCycle: { status: 'PAID' } },
        { onlinePayments: { some: this.payments.paidWhere() } },
        quotationPaid,
      ],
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

  /**
   * Global search (plan 27): the list's scope, matched on the number only (the
   * deal title and company name belong to the deals and companies groups).
   * Null without PROFORMAS view, so the group is left out.
   */
  async searchCandidates(
    user: AuthUser,
    q: string,
    take: number,
  ): Promise<SearchCandidate[] | null> {
    if (!hasPermission(user, MODULE, 'view')) return null;
    const scope = proformaScope(user);
    const select = { ...LIST, updatedAt: true };
    const [prefix, matches] = await Promise.all([
      this.prisma.proformaInvoice.findMany({
        where: {
          AND: [scope, { number: { startsWith: q, mode: 'insensitive' } }],
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
        select,
      }),
      this.prisma.proformaInvoice.findMany({
        where: {
          AND: [scope, { number: { contains: q, mode: 'insensitive' } }],
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take: SEARCH_CANDIDATES,
        select,
      }),
    ]);
    const rows = mergeById(prefix, matches);
    const items = await this.view.listItems(user, rows);
    return rows.flatMap((row, index): SearchCandidate[] => {
      const item = items[index];
      if (item === undefined) return [];
      return [
        {
          hit: {
            kind: 'PROFORMA',
            id: row.id,
            title: row.number,
            subtitle: item.deal.title,
            detail: null,
            status: item.state,
            archived: false,
          },
          matchText: [row.number.toLowerCase()],
          updatedAt: row.updatedAt,
        },
      ];
    });
  }

  /** The company name matches only for a company the reader may see (ACCOUNTS view and scope). */
  private visibleCompanyNameClause(
    user: AuthUser,
    search: string,
  ): Prisma.ProformaInvoiceWhereInput[] {
    if (!hasPermission(user, PermissionModule.ACCOUNTS, 'view')) return [];
    return [
      {
        deal: {
          account: {
            is: {
              ...ownerScope(user, PermissionModule.ACCOUNTS, 'ownerId'),
              name: { contains: search, mode: 'insensitive' },
            },
          },
        },
      },
    ];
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
        const { pdf } = await this.document.render(actorOf(user), row, true);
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
      const firstState = await this.payments.firstPaymentState(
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
      const firstBlock = firstPaymentBlock(firstState, liveFirst ?? null);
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
      let arrived: string | null = null;
      if (firstState.paidAt !== null) {
        arrived = companyDay(firstState.paidAt, user.company.timezone);
      } else if (firstState.paidByHandOn !== null) {
        arrived = firstState.paidByHandOn;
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

  async getPeriodSettings(user: AuthUser): Promise<PeriodProformaSettingsRead> {
    try {
      return await this.settings.getPeriodProformaSettings(user);
    } catch (error) {
      throw this.fail('getPeriodSettings', error, MSG_SETTINGS_FAILED);
    }
  }

  async savePeriodSettings(
    user: AuthUser,
    dto: SavePeriodProformaSettingsDto,
  ): Promise<PeriodProformaSettingsRead> {
    try {
      return await this.settings.savePeriodProformaSettings(user, dto);
    } catch (error) {
      throw this.fail('savePeriodSettings', error, MSG_SETTINGS_FAILED);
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
    const dealFacts = deal;
    if (
      source.kind === 'ACCEPTED' &&
      !(
        hasPermission(user, QUOTATIONS, 'view') &&
        isInScope(user, QUOTATIONS, deal.ownerId)
      )
    ) {
      throw new ForbiddenException(MSG_NO_QUOTATION_ACCESS);
    }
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
      const block = firstPaymentBlock(
        await this.payments.firstPaymentState(tx, companyId, dealId),
        liveFirst,
      );
      if (block !== null) throw new ConflictException(block);
      // Staff take over a job that waits for this quotation (plan 20, 5.8).
      if (source.kind === 'ACCEPTED') {
        await takeOverJob(tx, companyId, { quotationId: source.id }, 'CREATE');
      }
    }

    const attentionName =
      source.kind === 'ACCEPTED'
        ? source.attentionName
        : dealFacts.primaryContactId === null
          ? null
          : await this.contacts.visibleName(user, dealFacts.primaryContactId);
    const id = await this.maker.makeWithin(tx, actorOf(user), {
      dealId,
      deal: dealFacts,
      source,
      purpose: dto.purpose,
      period:
        periodStart === null || periodEnd === null
          ? null
          : { start: periodStart, end: periodEnd },
      attentionName,
    });
    return this.view.detailWithin(tx, user, id);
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
    await takeOverJob(tx, companyId, { proformaId: id }, 'EDIT');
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
      await this.maker.insertItems(tx, companyId, id, lines, amounts.perLine);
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
        await takeOverJob(tx, user.companyId, { proformaId: id }, 'WRITE');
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

  // --- the online link (plan 20, 5.12) ----------------------------------------

  /** Makes a link, or replaces the active one (the old one stops working). */
  async createLink(user: AuthUser, id: string): Promise<ProformaDetail> {
    try {
      await this.links.replace(user, id);
      // The old link is dead: a checkout it opened is closed (best effort, never throws).
      await this.closeCheckouts(user, id);
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('link', error, MSG_SAVE_FAILED);
    }
  }

  /** Turns the link off. Safe to repeat. */
  async turnOffLink(user: AuthUser, id: string): Promise<ProformaDetail> {
    try {
      await this.links.turnOff(user, id);
      await this.closeCheckouts(user, id);
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('link', error, MSG_SAVE_FAILED);
    }
  }

  /** Staff switch: let the client pay online, or not (bank transfer). */
  async updateLink(
    user: AuthUser,
    id: string,
    dto: UpdateProformaLinkDto,
  ): Promise<ProformaDetail> {
    try {
      await this.links.setAllowPayment(user, id, dto.allowPayment);
      if (!dto.allowPayment) {
        // An open checkout is closed after the commit; a paid or confirming one stays.
        await this.closeCheckouts(user, id);
      }
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('link', error, MSG_SAVE_FAILED);
    }
  }

  // --- cancel and paid by hand -----------------------------------------------

  async cancel(user: AuthUser, id: string): Promise<ProformaDetail> {
    try {
      // Refusals that need no lock come first, so a refused cancel never closes a page.
      assertCanCancel(
        await this.factsOfRow(user, await this.readOne(user, id)),
      );
      await this.closeCheckouts(user, id);
      const detail = await this.write(async (tx) => {
        const { row } = await lockProformaById(tx, this.deals, user, id);
        assertCanCancel(await this.factsOfRow(user, row));
        await this.assertNoCardMoney(tx, user.companyId, row);
        await takeOverJob(tx, user.companyId, { proformaId: id }, 'WRITE');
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
      assertCanMarkPaid(
        await this.factsOfRow(user, await this.readOne(user, id)),
      );
      await this.closeCheckouts(user, id);
      let activatedId: string | null = null;
      const detail = await this.write(async (tx) => {
        activatedId = null;
        const { row } = await lockProformaById(tx, this.deals, user, id);
        assertCanMarkPaid(await this.factsOfRow(user, row));
        await this.assertNoCardMoney(tx, user.companyId, row);
        await takeOverJob(tx, user.companyId, { proformaId: id }, 'WRITE');
        const reference = dto.reference ?? null;
        // A mark and a payment on the period never both count (plan 22, 5.4).
        const period = await this.billingMoney.periodMoney(tx, user.companyId, [
          id,
        ]);
        if (period.get(id)?.anyPayment === true) {
          throw new ConflictException(MSG_PERIOD_HAS_PAYMENTS);
        }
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
        // The money lands on the period, or waits for the setup, in this same
        // transaction (plan 22, 5.4).
        activatedId = await this.billingMoney.recordWithin(tx, {
          companyId: user.companyId,
          dealId: row.dealId,
          actorId: user.id,
          source: 'PROFORMA_MARK',
          proformaId: id,
          quotationId: null,
          onlinePaymentId: null,
          amount: row.total,
          currency: row.currency,
          paidOn: dto.paidOn,
          paidAt: null,
          method: dto.method,
          reference,
          testMode: false,
        });
        return this.view.detailWithin(tx, user, id);
      });
      this.billingMoney.kick(activatedId);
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
        await this.clearPaidWithin(tx, user, id, MSG_MARK_CLEARED);
        return this.view.detailWithin(tx, user, id);
      });
      this.logger.log(`[proformas:clearPaid] actor=${user.id} proforma=${id}`);
      return detail;
    } catch (error) {
      throw this.fail('clearPaid', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * Takes the paid mark back and voids the payment that mirrors it, in the
   * caller's transaction (plan 22, 5.4). Locks the deal and the deal's
   * proformas first; billing's void of a mark payment calls this before it
   * takes any period lock. Needs PROFORMAS view and BILLING create.
   */
  async clearPaidWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    reason: string,
  ): Promise<void> {
    this.assertMayHandleMoney(user);
    if (!hasPermission(user, PermissionModule.BILLING, 'create')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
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
    await this.billingMoney.voidMarkWithin(tx, {
      companyId: user.companyId,
      proformaId: id,
      actorId: user.id,
      reason,
    });
  }

  /** The paid-by-hand routes also need PROFORMAS view: the row is read in that scope. */
  private assertMayHandleMoney(user: AuthUser): void {
    if (!hasPermission(user, MODULE, 'view')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
  }

  /**
   * Before cancel and mark-as-paid: an open Stripe page of this proforma's
   * group is closed and settled first, outside any transaction (plan 20,
   * 5.11). A first payment closes every member's page. Never throws.
   */
  private async closeCheckouts(user: AuthUser, id: string): Promise<void> {
    const probe = await this.prisma.proformaInvoice.findFirst({
      where: { id, ...proformaScope(user) },
      select: { dealId: true, purpose: true },
    });
    if (probe === null) return;
    if (probe.purpose === 'FIRST_PAYMENT') {
      await this.payments.closeFirstPayment(user.companyId, probe.dealId);
    } else {
      await this.payments.closeOpen(user.companyId, { kind: 'PROFORMA', id });
    }
  }

  /**
   * Under the locks, once more: money that arrived, or a page still open, in
   * this proforma's group stops a cancel and a mark by hand, so money can't
   * reach a cancelled proforma.
   */
  private async assertNoCardMoney(
    tx: Prisma.TransactionClient,
    companyId: string,
    row: Pick<FullRow, 'id' | 'dealId' | 'purpose'>,
  ): Promise<void> {
    const facts = await this.payments.groupFacts(
      tx,
      companyId,
      { kind: 'PROFORMA', id: row.id },
      { dealId: row.dealId, firstPayment: row.purpose === 'FIRST_PAYMENT' },
    );
    if (facts.paid) throw new ConflictException(MSG_PAID);
    if (facts.processing) throw new ConflictException(MSG_CONFIRMING);
    if (facts.open) throw new ConflictException(MSG_STRIPE_OPEN);
  }

  /** The full row in the reader's scope, without a lock; 404 when out of scope. */
  private async readOne(user: AuthUser, id: string): Promise<FullRow> {
    const row = await this.prisma.proformaInvoice.findFirst({
      where: { id, ...proformaScope(user) },
      select: FULL,
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    return row;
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

  // --- for billing (plan 21, 5.5) ---------------------------------------------

  /**
   * The deal's live (draft or sent) first-payment proforma, and with
   * `received` the money that arrived for it. With `lock`, the deal's proforma
   * rows are locked first in the fixed order (the caller holds the deal lock).
   */
  async firstPaymentFacts(
    db: Prisma.TransactionClient,
    companyId: string,
    dealId: string,
    options: { lock: boolean; received: boolean },
  ): Promise<FirstPaymentFacts> {
    if (options.lock) await lockDealProformas(db, companyId, dealId);
    const [live, received] = await Promise.all([
      db.proformaInvoice.findFirst({
        where: {
          companyId,
          dealId,
          purpose: 'FIRST_PAYMENT',
          status: { in: ['DRAFT', 'SENT'] },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          number: true,
          status: true,
          currency: true,
          total: true,
          billingCycleId: true,
        },
      }),
      options.received
        ? this.payments.firstPaymentState(db, companyId, dealId)
        : Promise.resolve(null),
    ]);
    return {
      live:
        live === null
          ? null
          : {
              id: live.id,
              number: live.number,
              status: live.status === 'SENT' ? 'SENT' : 'DRAFT',
              currency: live.currency,
              total: live.total,
              billingCycleId: live.billingCycleId,
            },
      received,
    };
  }

  /** What people see of the live first proforma (Draft, Due, Overdue, Processing, Paid). */
  async firstProformaState(
    companyId: string,
    live: Pick<LiveFirstProforma, 'id'>,
    today: string,
  ): Promise<ProformaState> {
    const row = await this.prisma.proformaInvoice.findFirst({
      where: { id: live.id, companyId },
      select: {
        id: true,
        purpose: true,
        quotationId: true,
        status: true,
        dueOn: true,
        paidOn: true,
      },
    });
    if (row === null) return 'CANCELLED';
    const money = (await this.view.moneyFor(companyId, [row])).get(row.id);
    return stateOf(row, money?.money ?? NO_MONEY, today);
  }

  /**
   * In the setup transaction, under the deal lock: joins the deal's live
   * first-payment proforma to the first period when its currency and total
   * equal `expect`. Writes only `billingCycleId`, the one column a sent proforma
   * may still take. Returns the proforma id, or null when nothing was joined.
   */
  async linkFirstToCycleWithin(
    tx: Prisma.TransactionClient,
    companyId: string,
    dealId: string,
    cycleId: string,
    expect: { currency: string; total: Prisma.Decimal },
  ): Promise<string | null> {
    const { live } = await this.firstPaymentFacts(tx, companyId, dealId, {
      lock: false,
      received: false,
    });
    if (
      live === null ||
      live.currency !== expect.currency ||
      !live.total.equals(expect.total)
    ) {
      return null;
    }
    const written = await tx.proformaInvoice.updateMany({
      where: {
        id: live.id,
        companyId,
        dealId,
        purpose: 'FIRST_PAYMENT',
        status: { in: ['DRAFT', 'SENT'] },
      },
      data: { billingCycleId: cycleId },
    });
    return written.count === 1 ? live.id : null;
  }

  /**
   * A later period was just made: joins a live later-period proforma with the
   * same start, currency and total that was made before the period existed
   * (plan 22, 5.6). Under the deal lock. Returns the proforma id or null.
   */
  async linkLaterToCycleWithin(
    tx: Prisma.TransactionClient,
    companyId: string,
    dealId: string,
    cycle: {
      id: string;
      periodStart: string;
      currency: string;
      amount: Prisma.Decimal;
    },
  ): Promise<string | null> {
    const found = await tx.proformaInvoice.findFirst({
      where: {
        companyId,
        dealId,
        purpose: 'LATER_PERIOD',
        periodStart: toDate(cycle.periodStart),
        status: { in: ['DRAFT', 'SENT'] },
        billingCycleId: null,
        currency: cycle.currency,
        total: cycle.amount,
      },
      select: { id: true },
    });
    if (found === null) return null;
    const written = await tx.proformaInvoice.updateMany({
      where: { id: found.id, companyId, billingCycleId: null },
      data: { billingCycleId: cycle.id },
    });
    return written.count === 1 ? found.id : null;
  }

  /**
   * The automatic later-period job of one period, as the period sheet shows
   * it (plan 23, 4.3). The caller has proved the reader may see the period.
   */
  async periodAutomatic(
    companyId: string,
    billingCycleId: string,
  ): Promise<AutoProformaViewData | null> {
    const row = await this.prisma.autoPeriodProforma.findFirst({
      where: { billingCycleId, companyId },
      select: {
        status: true,
        reason: true,
        emailedAt: true,
        proforma: { select: { status: true } },
      },
    });
    if (row === null) return null;
    return autoView(row, { hasDraft: row.proforma?.status === 'DRAFT' });
  }

  /**
   * The proforma that bills each period: the live one, else none. The id is
   * hidden from a reader without PROFORMAS view or scope over the deal's
   * owner; the number stays (plan 21, 4.4).
   */
  async cycleProformas(
    user: AuthUser,
    cycleIds: readonly string[],
  ): Promise<Map<string, CycleProforma>> {
    const out = new Map<string, CycleProforma>();
    if (cycleIds.length === 0) return out;
    const rows = await this.prisma.proformaInvoice.findMany({
      where: {
        companyId: user.companyId,
        billingCycleId: { in: [...cycleIds] },
        status: { in: ['DRAFT', 'SENT'] },
      },
      select: {
        id: true,
        number: true,
        purpose: true,
        quotationId: true,
        status: true,
        dueOn: true,
        paidOn: true,
        billingCycleId: true,
        deal: { select: { ownerId: true } },
      },
    });
    const today = companyDay(new Date(), user.company.timezone);
    const money = await this.view.moneyFor(user.companyId, rows);
    for (const row of rows) {
      if (row.billingCycleId === null) continue;
      const open =
        hasPermission(user, MODULE, 'view') &&
        isInScope(user, MODULE, row.deal.ownerId);
      out.set(row.billingCycleId, {
        id: open ? row.id : null,
        number: row.number,
        state: stateOf(row, money.get(row.id)?.money ?? NO_MONEY, today),
      });
    }
    return out;
  }

  // --- helpers ---------------------------------------------------------------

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
