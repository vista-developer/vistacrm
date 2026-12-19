import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PreconditionFailedException,
  HttpStatus,
  ServiceUnavailableException,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ActivitiesService } from '../activities/activities.service';
import { AuditService } from '../audit/audit.service';
import type {
  QuotationLineValues,
  QuotationValues,
} from '../audit/audit.types';
import {
  CatalogUsageRegistry,
  type CatalogUsageCounts,
  type CatalogUsageIds,
} from '../catalog/catalog-usage.registry';
import { CatalogService } from '../catalog/catalog.service';
import type { CatalogSnapshots } from '../catalog/catalog.types';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope, ownerScope } from '../common/authorization/owner-scope';
import { addLocalDays, companyClock, companyDay } from '../common/company-time';
import { DEFAULT_TX_OPTIONS } from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import {
  describeError,
  describeMailError,
  describeStorageError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import type { QuotationDealFacts } from '../deals/deals.types';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import {
  fillPlaceholders,
  quotationEmail,
} from '../mail/templates/quotation.template';
import { longDate } from '../pdf/pdf-format';
import { PdfService } from '../pdf/pdf.service';
import { PrismaService } from '../prisma/prisma.service';
import { currencyDecimals } from '../settings/currencies';
import type { QuotationSettingsDto } from '../settings/dto/quotation-settings.dto';
import { SettingsService } from '../settings/settings.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import { settleFailedUpload } from '../storage/settle-upload';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../storage/storage.types';
import { StoredContentRegistry } from '../storage/stored-content.registry';
import type { ListQuotationsDto } from './dto/list-quotations.dto';
import type {
  DecideQuotationDto,
  PreviewQuotationTotalsDto,
  QuotationLineDto,
  SendQuotationDto,
  UpdateQuotationDto,
} from './dto/quotation-fields.dto';
import { buildQuotationDocument } from './quotation-document';
import {
  allocateNumberValue,
  formatNumber,
  peekNumberValue,
  periodOf,
} from './quotation-number';
import {
  MSG_FROZEN,
  MSG_OTHER_ACCEPTED,
  assertCanCreate,
  assertCanDecide,
  assertCanEdit,
  assertCanRevise,
  assertCanSend,
  leaseActive,
  quotationActions,
  type QuotationFacts,
} from './quotation-status';
import {
  quotationTotals,
  type LineInput,
  type QuotationTotals,
} from './quotation-totals';
import type {
  DealQuotations,
  QuotationDealRef,
  QuotationDetail,
  QuotationLine,
  QuotationListItem,
  QuotationPdf,
  QuotationSendOptions,
  QuotationSettings,
  QuotationTotalsView,
} from './quotations.types';

const MSG_NOT_FOUND = 'Quotation not found';
const MSG_DEAL_NOT_FOUND = 'Deal not found';
const MSG_VERSION_REQUIRED = 'Reload and try again';
const MSG_VERSION = 'This quotation was just changed. Reload and try again';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_NO_MAIL =
  'Email is not set up. Download the PDF, send it yourself, then use Mark as sent';
const MSG_MAIL_FAILED =
  'The email could not be sent. Nothing was changed. Try again';
const MSG_PDF_MISSING = 'The PDF could not be found';
const MSG_SEND_FAILED = 'The quotation could not be sent. Try again';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_HAS_DRAFT = 'This deal already has a draft';
const MSG_NO_CATALOG = "You can't pick from the catalog";
const MSG_LINE_GONE = 'This line no longer exists. Reload and try again';
const MSG_BOTH_CATALOG = 'Choose a service or a package, not both';
const MSG_NAME_FROM_CATALOG = 'The name comes from the catalog';
const MSG_NEEDS_NAME = 'Enter a name for every custom line';
const MSG_CATALOG_ON_OLD_LINE = 'A catalog item can only be set on a new line';
const MSG_CURRENCY = 'Choose one of the active currencies';
const MSG_PAST_DATE = 'Choose today or a later date';
const MSG_RECIPIENT = "One of these contacts can't receive this quotation";
const MSG_NUMBER_TAKEN = 'This number is already used. Try again';
const MSG_LOAD_FAILED = 'Failed to load quotations';
const MSG_SAVE_FAILED = 'Failed to save the quotation';
const MSG_SETTINGS_FAILED = 'Failed to load the quotation settings';

const MODULE = PermissionModule.QUOTATIONS;
const DEALS = PermissionModule.DEALS;

const DEAL_SELECT = {
  id: true,
  title: true,
  ownerId: true,
  archivedAt: true,
  primaryContactId: true,
  owner: { select: { name: true } },
  account: { select: { id: true, name: true } },
  stage: { select: { type: true } },
  quotations: { select: { version: true, status: true } },
} satisfies Prisma.DealSelect;

const LIST = {
  id: true,
  number: true,
  version: true,
  status: true,
  currency: true,
  billingInterval: true,
  total: true,
  validUntil: true,
  sentAt: true,
  createdAt: true,
  revisedTo: { select: { id: true } },
  deal: { select: DEAL_SELECT },
} satisfies Prisma.QuotationSelect;

const FULL = {
  ...LIST,
  dealId: true,
  attentionName: true,
  terms: true,
  vatRate: true,
  subtotal: true,
  discountTotal: true,
  vatAmount: true,
  revisedFromId: true,
  sendStartedAt: true,
  sentByEmail: true,
  pdfStorageKey: true,
  decidedAt: true,
  decisionNote: true,
  expiredAt: true,
  supersededAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true } },
  sentBy: { select: { id: true, name: true } },
  decidedBy: { select: { id: true, name: true } },
  items: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      serviceId: true,
      packageId: true,
      name: true,
      description: true,
      includes: true,
      quantity: true,
      unitPrice: true,
      vatMode: true,
      discount: true,
      vatRate: true,
      netAmount: true,
      vatAmount: true,
      totalAmount: true,
    },
  },
} satisfies Prisma.QuotationSelect;

type ListRow = Prisma.QuotationGetPayload<{ select: typeof LIST }>;
type FullRow = Prisma.QuotationGetPayload<{ select: typeof FULL }>;
type ItemRow = FullRow['items'][number];
type Include = { name: string; included: boolean; note: string | null };

/** A line as it will be stored, before the totals are known. */
type DraftLine = {
  serviceId: string | null;
  packageId: string | null;
  name: string;
  description: string | null;
  includes: Include[] | null;
  quantity: string;
  unitPrice: string;
  vatMode: LineInput['vatMode'];
  discount: string;
};

type Recipient = { id: string; name: string };

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function readIncludes(value: Prisma.JsonValue | null): Include[] | null {
  if (!Array.isArray(value)) return null;
  const out: Include[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      continue;
    }
    const { name, included, note } = entry as Record<string, unknown>;
    if (typeof name === 'string' && typeof included === 'boolean') {
      out.push({
        name,
        included,
        note: typeof note === 'string' ? note : null,
      });
    }
  }
  return out;
}

function kindOf(item: {
  serviceId: string | null;
  packageId: string | null;
}): 'SERVICE' | 'PACKAGE' | 'CUSTOM' {
  if (item.serviceId !== null) return 'SERVICE';
  if (item.packageId !== null) return 'PACKAGE';
  return 'CUSTOM';
}

function auditLine(item: DraftLine): QuotationLineValues {
  return {
    kind: kindOf(item),
    catalogId: item.serviceId ?? item.packageId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    vatMode: item.vatMode,
    discount: item.discount,
  };
}

/** A stored line as the maths and the copy see it. */
function storedLine(item: ItemRow): DraftLine {
  return {
    serviceId: item.serviceId,
    packageId: item.packageId,
    name: item.name,
    description: item.description,
    includes: readIncludes(item.includes),
    quantity: item.quantity.toFixed(2),
    unitPrice: item.unitPrice.toFixed(2),
    vatMode: item.vatMode,
    discount: item.discount.toFixed(2),
  };
}

/** `If-Match` carries `"<updatedAt ISO>"`; quotes and a weak prefix are tolerated. */
function sameVersion(header: string, updatedAt: Date): boolean {
  const bare = header.trim().replace(/^W\//, '').replace(/^"|"$/g, '');
  return bare === updatedAt.toISOString();
}

function formatVersion(number: string, version: number): string {
  return `${number} v${version}`;
}

function viewOf(totals: QuotationTotals): QuotationTotalsView {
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

function orderOf(
  sort: ListQuotationsDto['sort'],
): Prisma.QuotationOrderByWithRelationInput[] {
  switch (sort) {
    case 'number':
      return [{ number: 'asc' }, { version: 'asc' }];
    case '-number':
      return [{ number: 'desc' }, { version: 'desc' }];
    case 'createdAt':
      return [{ createdAt: 'asc' }];
    case '-createdAt':
      return [{ createdAt: 'desc' }];
    case 'validUntil':
      return [{ validUntil: 'asc' }];
    case '-validUntil':
      return [{ validUntil: 'desc' }];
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

/**
 * Quotations (plan 19). A quotation has no owner of its own: it belongs to its
 * deal's owner, so every read filters on QUOTATIONS scope through the deal.
 * Every write locks the deal first (through `DealsService`), then the deal's
 * quotation rows, so two writes on one deal run one after the other. No email
 * is sent from inside a transaction.
 */
@Injectable()
export class QuotationsService implements OnModuleInit {
  private readonly logger = new Logger(QuotationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    private readonly contacts: ContactsService,
    private readonly catalog: CatalogService,
    private readonly catalogUsage: CatalogUsageRegistry,
    private readonly settings: SettingsService,
    private readonly activities: ActivitiesService,
    private readonly pdf: PdfService,
    private readonly mail: MailService,
    private readonly cleanup: FileCleanupService,
    private readonly stored: StoredContentRegistry,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  onModuleInit(): void {
    this.catalogUsage.register({
      key: 'quotations',
      count: (db, companyId, ids) => this.countCatalogUse(db, companyId, ids),
    });
    this.stored.register({
      key: 'quotations',
      isUsed: async (storageKey) =>
        (await this.prisma.quotation.findFirst({
          where: { pdfStorageKey: storageKey },
          select: { id: true },
        })) !== null,
    });
  }

  /** Quotation lines per catalog item, every status. */
  private async countCatalogUse(
    db: Prisma.TransactionClient,
    companyId: string,
    ids: CatalogUsageIds,
  ): Promise<CatalogUsageCounts> {
    const services = new Map<string, number>();
    const packages = new Map<string, number>();
    if (ids.serviceIds.length > 0) {
      const rows = await db.quotationItem.groupBy({
        by: ['serviceId'],
        where: { companyId, serviceId: { in: [...ids.serviceIds] } },
        _count: { _all: true },
      });
      for (const row of rows) {
        if (row.serviceId !== null)
          services.set(row.serviceId, row._count._all);
      }
    }
    if (ids.packageIds.length > 0) {
      const rows = await db.quotationItem.groupBy({
        by: ['packageId'],
        where: { companyId, packageId: { in: [...ids.packageIds] } },
        _count: { _all: true },
      });
      for (const row of rows) {
        if (row.packageId !== null)
          packages.set(row.packageId, row._count._all);
      }
    }
    return { services, packages };
  }

  // --- reads -----------------------------------------------------------------

  async list(
    user: AuthUser,
    query: ListQuotationsDto,
  ): Promise<Paginated<QuotationListItem>> {
    try {
      const today = companyDay(new Date(), user.company.timezone);
      const and: Prisma.QuotationWhereInput[] = [this.scopeWhere(user)];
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
      if (query.statuses) and.push({ status: { in: query.statuses } });
      if (query.ownerIds) {
        and.push({ deal: { ownerId: { in: query.ownerIds } } });
      }
      if (query.versions === 'LATEST') and.push({ revisedTo: null });
      if (query.expiringWithinDays !== undefined) {
        and.push({
          status: 'SENT',
          validUntil: {
            gte: toDate(today),
            lte: toDate(addLocalDays(today, query.expiringWithinDays)),
          },
        });
      }
      const where: Prisma.QuotationWhereInput = { AND: and };
      const [total, rows] = await Promise.all([
        this.prisma.quotation.count({ where }),
        this.prisma.quotation.findMany({
          where,
          orderBy: [...orderOf(query.sort), { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: LIST,
        }),
      ]);
      return {
        items: rows.map((row) => this.toListItem(user, row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  async get(user: AuthUser, id: string): Promise<QuotationDetail> {
    try {
      const row = await this.prisma.quotation.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: FULL,
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      return await this.toDetail(this.prisma, user, row);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  async listForDeal(user: AuthUser, dealId: string): Promise<DealQuotations> {
    try {
      const deal = await this.deals.quotationDealRead(user, dealId);
      if (deal === null) throw new NotFoundException(MSG_DEAL_NOT_FOUND);
      const rows = await this.prisma.quotation.findMany({
        where: { ...this.scopeWhere(user), dealId },
        orderBy: { version: 'desc' },
        select: LIST,
      });
      const canCreate =
        hasPermission(user, MODULE, 'create') &&
        hasPermission(user, DEALS, 'view') &&
        isInScope(user, DEALS, deal.ownerId) &&
        rows.length === 0 &&
        !deal.archived &&
        deal.stageType === 'OPEN';
      return {
        items: rows.map((row) => this.toListItem(user, row)),
        canCreate,
      };
    } catch (error) {
      throw this.fail('listForDeal', error, MSG_LOAD_FAILED);
    }
  }

  /** The same maths as a save, at the current rate; nothing is written. */
  async previewTotals(
    user: AuthUser,
    dto: PreviewQuotationTotalsDto,
  ): Promise<QuotationTotalsView> {
    try {
      const rate = await this.settings.vatRate(user.companyId);
      return viewOf(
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

  async sendOptions(user: AuthUser, id: string): Promise<QuotationSendOptions> {
    try {
      const row = await this.prisma.quotation.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: FULL,
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      const [options, profile, setting] = await Promise.all([
        this.contacts.emailOptions(user, row.deal.account.id),
        this.settings.companyProfile(user.companyId),
        this.settings.quotationSettings(user.companyId),
      ]);
      const primary = options.find(
        (option) => option.id === row.deal.primaryContactId,
      );
      const values = {
        number: formatVersion(row.number, row.version),
        company: profile.legalName,
        name: primary?.name ?? '',
        validUntil: longDate(dateOnly(row.validUntil)),
        sender: user.name,
      };
      return {
        mailConfigured: this.mail.isConfigured(),
        contacts: options,
        defaultContactIds: primary === undefined ? [] : [primary.id],
        subject: fillPlaceholders(setting.emailSubject, values),
        message: fillPlaceholders(setting.emailMessage, values),
        senderEmail: user.email,
      };
    } catch (error) {
      throw this.fail('sendOptions', error, MSG_LOAD_FAILED);
    }
  }

  /** A draft renders on the fly with a DRAFT mark; any other status streams the stored file. */
  async pdfOf(user: AuthUser, id: string): Promise<QuotationPdf> {
    try {
      const row = await this.prisma.quotation.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: FULL,
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      const filename = `${row.number}-v${row.version}.pdf`;
      this.logger.log(`[quotations:pdf] actor=${user.id} quotation=${id}`);
      if (row.status === 'DRAFT') {
        const document = await this.documentOf(user, row, true);
        return {
          content: await this.pdf.renderSalesDocument(document, {
            compress: true,
          }),
          filename,
        };
      }
      if (row.pdfStorageKey === null) {
        this.logger.error(`[quotations:pdf] no stored pdf quotation=${id}`);
        throw new InternalServerErrorException(MSG_PDF_MISSING);
      }
      return {
        content: await this.readStored(row.pdfStorageKey, id),
        filename,
      };
    } catch (error) {
      throw this.fail('pdf', error, MSG_LOAD_FAILED);
    }
  }

  // --- settings (the module's own configuration) -------------------------------

  async getSettings(user: AuthUser): Promise<QuotationSettings> {
    try {
      return await this.withNextNumber(
        user,
        await this.settings.getQuotationSettings(user),
      );
    } catch (error) {
      throw this.fail('getSettings', error, MSG_SETTINGS_FAILED);
    }
  }

  async saveSettings(
    user: AuthUser,
    dto: QuotationSettingsDto,
  ): Promise<QuotationSettings> {
    try {
      return await this.withNextNumber(
        user,
        await this.settings.saveQuotationSettings(user, dto),
      );
    } catch (error) {
      throw this.fail('saveSettings', error, MSG_SETTINGS_FAILED);
    }
  }

  private async withNextNumber(
    user: AuthUser,
    read: Omit<QuotationSettings, 'nextNumber'>,
  ): Promise<QuotationSettings> {
    const period = periodOf(new Date(), user.company.timezone);
    const value = await peekNumberValue(this.prisma, user.companyId, period);
    return { ...read, nextNumber: formatNumber(read.prefix, period, value) };
  }

  // --- writes ----------------------------------------------------------------

  async create(user: AuthUser, dealId: string): Promise<QuotationDetail> {
    try {
      const detail = await this.write((tx) =>
        this.createWithin(tx, user, dealId),
      );
      this.logger.log(
        `[quotations:create] actor=${user.id} quotation=${detail.id}`,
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
  ): Promise<QuotationDetail> {
    const companyId = user.companyId;
    const deal = await this.deals.lockForQuotation(tx, user, dealId);
    const existing = await tx.quotation.count({ where: { companyId, dealId } });
    assertCanCreate(
      { archived: deal.archived, stageType: deal.stageType },
      existing,
    );
    const [setting, rate] = await Promise.all([
      this.settings.quotationSettings(companyId, tx),
      this.settings.vatRate(companyId, tx),
    ]);
    const now = new Date();
    const today = companyDay(now, user.company.timezone);

    const lines = await this.firstLines(tx, companyId, deal);
    const totals = quotationTotals(lines, rate, deal.currency);
    const attentionName =
      deal.primaryContactId === null
        ? null
        : await this.contacts.visibleName(user, deal.primaryContactId);

    const period = periodOf(now, user.company.timezone);
    let number: string | null = null;
    for (let attempt = 0; attempt < 2 && number === null; attempt += 1) {
      const value = await allocateNumberValue(tx, companyId, period);
      const candidate = formatNumber(setting.prefix, period, value);
      const taken = await tx.quotation.findFirst({
        where: { companyId, number: candidate },
        select: { id: true },
      });
      if (taken === null) number = candidate;
    }
    if (number === null) throw new ConflictException(MSG_NUMBER_TAKEN);

    const validUntil = addLocalDays(today, setting.validityDays);
    const created = await tx.quotation.create({
      data: {
        companyId,
        dealId,
        number,
        version: 1,
        currency: deal.currency,
        billingInterval: deal.billingInterval,
        validUntil: toDate(validUntil),
        attentionName,
        terms: setting.terms,
        vatRate: rate,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        vatAmount: totals.vatAmount,
        total: totals.total,
        createdById: user.id,
      },
      select: { id: true },
    });
    await this.insertItems(tx, companyId, created.id, lines, totals, rate);
    await this.audit.record(tx, user, [
      {
        action: 'quotation.created',
        entityId: created.id,
        after: {
          number,
          version: 1,
          currency: deal.currency,
          billingInterval: deal.billingInterval,
          validUntil,
          total: totals.total,
          lines: lines.map(auditLine),
          revisedFromId: null,
        },
      },
    ]);
    return this.readWithin(tx, user, created.id);
  }

  /** One line from the deal's catalog link, or a custom line named after the deal. */
  private async firstLines(
    tx: Prisma.TransactionClient,
    companyId: string,
    deal: QuotationDealFacts,
  ): Promise<DraftLine[]> {
    const base = {
      quantity: '1',
      unitPrice: deal.amount ?? '0',
      vatMode: deal.vatMode,
      discount: '0',
    };
    const link =
      deal.serviceId !== null
        ? ({ kind: 'SERVICE', id: deal.serviceId } as const)
        : deal.packageId !== null
          ? ({ kind: 'PACKAGE', id: deal.packageId } as const)
          : null;
    if (link === null) {
      return [
        {
          ...base,
          serviceId: null,
          packageId: null,
          name: deal.title.slice(0, 200),
          description: null,
          includes: null,
        },
      ];
    }
    // The deal already links to it, so an archived item may stay.
    await this.catalog.lockPickable(tx, companyId, link, link);
    const snapshots = await this.catalog.snapshot(tx, companyId, {
      serviceIds: link.kind === 'SERVICE' ? [link.id] : [],
      packageIds: link.kind === 'PACKAGE' ? [link.id] : [],
    });
    const snap =
      link.kind === 'SERVICE'
        ? snapshots.services.get(link.id)
        : snapshots.packages.get(link.id);
    if (snap === undefined) throw new NotFoundException(MSG_DEAL_NOT_FOUND);
    return [
      {
        ...base,
        serviceId: link.kind === 'SERVICE' ? link.id : null,
        packageId: link.kind === 'PACKAGE' ? link.id : null,
        name: snap.name,
        description: snap.description,
        includes: snap.includes,
      },
    ];
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateQuotationDto,
    ifMatch: string | undefined,
  ): Promise<QuotationDetail> {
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
      this.logger.log(`[quotations:update] actor=${user.id} quotation=${id}`);
      return detail;
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  private async updateWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    dto: UpdateQuotationDto,
    ifMatch: string,
  ): Promise<QuotationDetail> {
    const companyId = user.companyId;
    const { row, facts } = await this.lockSeries(tx, user, id);
    if (!sameVersion(ifMatch, row.updatedAt)) {
      throw new PreconditionFailedException(MSG_VERSION);
    }
    assertCanEdit(facts);

    const today = companyDay(new Date(), user.company.timezone);
    const currency = dto.currency ?? row.currency;
    if (dto.currency !== undefined && dto.currency !== row.currency) {
      const active = (await this.settings.currencies(companyId, tx)).active;
      if (!active.includes(dto.currency)) {
        throw fieldError('currency', MSG_CURRENCY);
      }
    }
    if (
      dto.validUntil !== undefined &&
      dto.validUntil !== dateOnly(row.validUntil) &&
      dto.validUntil < today
    ) {
      throw fieldError('validUntil', MSG_PAST_DATE);
    }
    const lines =
      dto.items === undefined
        ? row.items.map(storedLine)
        : await this.resolveLines(tx, user, row, dto.items);
    const rate = await this.settings.vatRate(companyId, tx);
    const totals = quotationTotals(lines, rate, currency);

    const billingInterval = dto.billingInterval ?? row.billingInterval;
    const validUntil = dto.validUntil ?? dateOnly(row.validUntil);
    const attentionName =
      dto.attentionName === undefined ? row.attentionName : dto.attentionName;
    const terms = dto.terms === undefined ? row.terms : dto.terms;

    await tx.quotationItem.deleteMany({ where: { quotationId: id } });
    await this.insertItems(tx, companyId, id, lines, totals, rate);
    await tx.quotation.update({
      where: { id },
      data: {
        currency,
        billingInterval,
        validUntil: toDate(validUntil),
        attentionName,
        terms,
        vatRate: rate,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        vatAmount: totals.vatAmount,
        total: totals.total,
      },
      select: { id: true },
    });

    const before: Partial<QuotationValues> = {};
    const after: Partial<QuotationValues> = {};
    const note = <K extends keyof QuotationValues>(
      key: K,
      from: QuotationValues[K],
      to: QuotationValues[K],
    ): void => {
      if (JSON.stringify(from) === JSON.stringify(to)) return;
      before[key] = from;
      after[key] = to;
    };
    note('currency', row.currency, currency);
    note('billingInterval', row.billingInterval, billingInterval);
    note('validUntil', dateOnly(row.validUntil), validUntil);
    note('attentionName', row.attentionName, attentionName);
    note('terms', row.terms, terms);
    note(
      'lines',
      row.items.map(storedLine).map(auditLine),
      lines.map(auditLine),
    );
    note('total', row.total.toFixed(2), totals.total);
    if (Object.keys(after).length > 0) {
      await this.audit.record(tx, user, [
        { action: 'quotation.updated', entityId: id, before, after },
      ]);
    }
    return this.readWithin(tx, user, id);
  }

  /** The whole replacement line list of a draft: kept lines, new catalog lines, custom lines. */
  private async resolveLines(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    row: FullRow,
    items: QuotationLineDto[],
  ): Promise<DraftLine[]> {
    const stored = new Map(row.items.map((item) => [item.id, item]));
    const newServices = new Set<string>();
    const newPackages = new Set<string>();
    for (const line of items) {
      if (line.serviceId !== undefined && line.packageId !== undefined) {
        throw fieldError('items', MSG_BOTH_CATALOG);
      }
      if (line.id !== undefined) {
        if (!stored.has(line.id)) throw fieldError('items', MSG_LINE_GONE);
        if (line.serviceId !== undefined || line.packageId !== undefined) {
          throw fieldError('items', MSG_CATALOG_ON_OLD_LINE);
        }
      } else if (line.serviceId !== undefined) {
        newServices.add(line.serviceId);
      } else if (line.packageId !== undefined) {
        newPackages.add(line.packageId);
      }
    }
    const snapshots = await this.pickCatalog(
      tx,
      user,
      newServices,
      newPackages,
    );

    return items.map((line): DraftLine => {
      const amounts = {
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        vatMode: line.vatMode,
        discount: line.discount ?? '0',
      };
      if (line.id !== undefined) {
        const kept = stored.get(line.id);
        if (kept === undefined) throw fieldError('items', MSG_LINE_GONE);
        const linked = kept.serviceId !== null || kept.packageId !== null;
        if (linked && line.name !== undefined) {
          throw fieldError('items', MSG_NAME_FROM_CATALOG);
        }
        return {
          ...amounts,
          serviceId: kept.serviceId,
          packageId: kept.packageId,
          name: linked ? kept.name : (line.name ?? kept.name),
          description:
            line.description === undefined
              ? kept.description
              : line.description,
          includes: readIncludes(kept.includes),
        };
      }
      if (line.serviceId !== undefined || line.packageId !== undefined) {
        if (line.name !== undefined) {
          throw fieldError('items', MSG_NAME_FROM_CATALOG);
        }
        const snap =
          line.serviceId !== undefined
            ? snapshots.services.get(line.serviceId)
            : snapshots.packages.get(line.packageId ?? '');
        if (snap === undefined) throw fieldError('items', MSG_LINE_GONE);
        return {
          ...amounts,
          serviceId: line.serviceId ?? null,
          packageId: line.packageId ?? null,
          name: snap.name,
          description:
            line.description === undefined
              ? snap.description
              : line.description,
          includes: snap.includes,
        };
      }
      if (line.name === undefined) throw fieldError('items', MSG_NEEDS_NAME);
      return {
        ...amounts,
        serviceId: null,
        packageId: null,
        name: line.name,
        description: line.description ?? null,
        includes: null,
      };
    });
  }

  /** Share-locks newly picked catalog items (services, then packages, in id order). */
  private async pickCatalog(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    serviceIds: Set<string>,
    packageIds: Set<string>,
  ): Promise<CatalogSnapshots> {
    if (serviceIds.size + packageIds.size === 0) {
      return { services: new Map(), packages: new Map() };
    }
    if (!hasPermission(user, PermissionModule.CATALOG, 'view')) {
      throw new ForbiddenException(MSG_NO_CATALOG);
    }
    const lock = async (
      kind: 'SERVICE' | 'PACKAGE',
      ids: Set<string>,
    ): Promise<void> => {
      for (const id of [...ids].sort()) {
        try {
          await this.catalog.lockPickable(
            tx,
            user.companyId,
            { kind, id },
            null,
          );
        } catch (error) {
          if (error instanceof BadRequestException) {
            throw fieldError('items', error.message);
          }
          throw error;
        }
      }
    };
    await lock('SERVICE', serviceIds);
    await lock('PACKAGE', packageIds);
    return this.catalog.snapshot(tx, user.companyId, {
      serviceIds: [...serviceIds],
      packageIds: [...packageIds],
    });
  }

  async remove(user: AuthUser, id: string): Promise<{ id: string }> {
    try {
      await this.write(async (tx) => {
        const { row, facts } = await this.lockSeries(tx, user, id);
        assertCanEdit(facts);
        await tx.quotation.delete({ where: { id } });
        await this.audit.record(tx, user, [
          {
            action: 'quotation.deleted',
            entityId: id,
            before: {
              number: row.number,
              version: row.version,
              total: row.total.toFixed(2),
            },
          },
        ]);
      });
      this.logger.log(`[quotations:delete] actor=${user.id} quotation=${id}`);
      return { id };
    } catch (error) {
      throw this.fail('delete', error, MSG_SAVE_FAILED);
    }
  }

  async revise(user: AuthUser, id: string): Promise<QuotationDetail> {
    try {
      const detail = await this.write(async (tx) => {
        const companyId = user.companyId;
        const { row, facts } = await this.lockSeries(tx, user, id);
        assertCanRevise(facts);
        const [setting, rate] = await Promise.all([
          this.settings.quotationSettings(companyId, tx),
          this.settings.vatRate(companyId, tx),
        ]);
        const today = companyDay(new Date(), user.company.timezone);
        const old = dateOnly(row.validUntil);
        const validUntil =
          old < today ? addLocalDays(today, setting.validityDays) : old;
        const lines = row.items.map(storedLine);
        const totals = quotationTotals(lines, rate, row.currency);
        const version = facts.latestVersion + 1;
        const created = await tx.quotation.create({
          data: {
            companyId,
            dealId: row.dealId,
            number: row.number,
            version,
            currency: row.currency,
            billingInterval: row.billingInterval,
            validUntil: toDate(validUntil),
            attentionName: row.attentionName,
            terms: row.terms,
            vatRate: rate,
            subtotal: totals.subtotal,
            discountTotal: totals.discountTotal,
            vatAmount: totals.vatAmount,
            total: totals.total,
            revisedFromId: row.id,
            createdById: user.id,
          },
          select: { id: true },
        });
        await this.insertItems(
          tx,
          companyId,
          created.id,
          row.items.map(storedLine),
          totals,
          rate,
        );
        await this.audit.record(tx, user, [
          {
            action: 'quotation.created',
            entityId: created.id,
            after: {
              number: row.number,
              version,
              currency: row.currency,
              billingInterval: row.billingInterval,
              validUntil,
              total: totals.total,
              lines: lines.map(auditLine),
              revisedFromId: row.id,
            },
          },
        ]);
        return this.readWithin(tx, user, created.id);
      });
      this.logger.log(
        `[quotations:revise] actor=${user.id} from=${id} quotation=${detail.id}`,
      );
      return detail;
    } catch (error) {
      throw this.fail('revise', error, MSG_SAVE_FAILED);
    }
  }

  async decide(
    user: AuthUser,
    id: string,
    dto: DecideQuotationDto,
  ): Promise<QuotationDetail> {
    try {
      const detail = await this.write(async (tx) => {
        const { row, facts } = await this.lockSeries(tx, user, id);
        const today = companyDay(new Date(), user.company.timezone);
        assertCanDecide(facts, dto.status, today);
        const note = dto.note ?? null;
        const written = await tx.quotation.updateMany({
          where: { id, status: 'SENT' },
          data: {
            status: dto.status,
            decidedAt: new Date(),
            decidedById: user.id,
            decisionNote: note,
          },
        });
        if (written.count !== 1) throw new ConflictException(MSG_VERSION);
        if (dto.status === 'ACCEPTED') {
          await this.deals.moveToAwaitingPayment(
            tx,
            user.companyId,
            user.id,
            row.dealId,
          );
          await this.audit.record(tx, user, [
            { action: 'quotation.accepted', entityId: id, after: { note } },
          ]);
        } else {
          await this.audit.record(tx, user, [
            { action: 'quotation.rejected', entityId: id, after: { note } },
          ]);
        }
        return this.readWithin(tx, user, id);
      });
      this.logger.log(
        `[quotations:decide] actor=${user.id} quotation=${id} status=${dto.status}`,
      );
      return detail;
    } catch (error) {
      throw this.fail('decide', error, MSG_SAVE_FAILED);
    }
  }

  // --- send and mark as sent -------------------------------------------------

  send(
    user: AuthUser,
    id: string,
    dto: SendQuotationDto,
    ifMatch: string | undefined,
  ): Promise<QuotationDetail> {
    return this.issue(user, id, ifMatch, dto);
  }

  markSent(
    user: AuthUser,
    id: string,
    ifMatch: string | undefined,
  ): Promise<QuotationDetail> {
    return this.issue(user, id, ifMatch, null);
  }

  /**
   * Three steps so no email goes out from inside a transaction. A is the check
   * and the lease; the PDF, the stored copy and the email happen with no
   * transaction open; B settles the result.
   */
  private async issue(
    user: AuthUser,
    id: string,
    ifMatch: string | undefined,
    dto: SendQuotationDto | null,
  ): Promise<QuotationDetail> {
    if (ifMatch === undefined) {
      throw new HttpException(
        MSG_VERSION_REQUIRED,
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    const method = dto === null ? 'markSent' : 'send';
    if (dto !== null && !this.mail.isConfigured()) {
      throw new ServiceUnavailableException(MSG_NO_MAIL);
    }
    // Set once the clean-up row exists: from then on a failure must settle it.
    let reserved: string | null = null;
    let lease: Date | null = null;
    try {
      // Step A.
      const claimed = await this.write((tx) =>
        this.claimWithin(tx, user, id, ifMatch, dto),
      );
      lease = claimed.lease;

      // Step 2, no transaction open.
      const row = await this.prisma.quotation.findFirst({
        where: { id, companyId: user.companyId },
        select: FULL,
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      const resend = row.status === 'SENT';
      let content: Buffer;
      let key = row.pdfStorageKey;
      if (resend) {
        if (key === null) {
          throw new InternalServerErrorException(MSG_PDF_MISSING);
        }
        content = await this.readStored(key, id);
      } else {
        const document = await this.documentOf(user, row, false);
        content = await this.pdf.renderSalesDocument(document, {
          compress: true,
        });
        key = `documents/${user.companyId}/quotation/${id}/${randomUUID()}.pdf`;
        await this.cleanup.expect(key);
        reserved = key;
        try {
          await this.storage.save(key, content, 'application/pdf');
        } catch (error) {
          this.logger.error(
            `[quotations:${method}] storage write failed quotation=${id}: ${describeStorageError(error)}`,
          );
          throw new InternalServerErrorException(MSG_SEND_FAILED);
        }
      }
      if (dto !== null) {
        await this.email(user, row, dto, claimed.emails, content);
      }

      // Step B.
      const detail = await this.write((tx) =>
        this.settleWithin(tx, user, id, {
          key: resend ? null : key,
          lease: resend ? null : lease,
          byEmail: dto !== null,
          resend,
          recipients: claimed.recipients,
        }),
      );
      this.logger.log(
        `[quotations:${method}] actor=${user.id} quotation=${id}`,
      );
      return detail;
    } catch (error) {
      await this.undoIssue(user, id, lease, reserved);
      throw this.fail(method, error, MSG_SEND_FAILED);
    }
  }

  private async claimWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    ifMatch: string,
    dto: SendQuotationDto | null,
  ): Promise<{
    lease: Date | null;
    emails: string[];
    recipients: Recipient[];
  }> {
    const { row, facts, deal } = await this.lockSeries(tx, user, id);
    if (!sameVersion(ifMatch, row.updatedAt)) {
      throw new PreconditionFailedException(MSG_VERSION);
    }
    const today = companyDay(new Date(), user.company.timezone);
    assertCanSend(facts, today);
    if (dto === null && row.status !== 'DRAFT') {
      throw new ConflictException(MSG_FROZEN);
    }
    let emails: string[] = [];
    let recipients: Recipient[] = [];
    if (dto !== null) {
      const options = await this.contacts.emailOptions(user, deal.accountId);
      const chosen = dto.contactIds.map((contactId) =>
        options.find((option) => option.id === contactId),
      );
      const found = chosen.flatMap((option) => (option ? [option] : []));
      if (found.length !== chosen.length) {
        throw fieldError('contactIds', MSG_RECIPIENT);
      }
      emails = found.map((option) => option.email);
      recipients = found.map((option) => ({
        id: option.id,
        name: option.name,
      }));
    }
    if (row.status !== 'DRAFT') return { lease: null, emails, recipients };

    // The draft is priced again at the current rate and the rate is frozen with it.
    const rate = await this.settings.vatRate(user.companyId, tx);
    const lines = row.items.map(storedLine);
    const totals = quotationTotals(lines, rate, row.currency);
    // In place, so line ids survive a failed send.
    for (const [position, stored] of row.items.entries()) {
      const worked = totals.lines[position];
      if (worked === undefined) throw new Error('Line totals missing');
      await tx.quotationItem.update({
        where: { id: stored.id },
        data: {
          vatRate: rate,
          netAmount: worked.net,
          vatAmount: worked.vat,
          totalAmount: worked.total,
        },
        select: { id: true },
      });
    }
    const lease = new Date();
    await tx.quotation.update({
      where: { id },
      data: {
        vatRate: rate,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        vatAmount: totals.vatAmount,
        total: totals.total,
        sendStartedAt: lease,
      },
      select: { id: true },
    });
    return { lease, emails, recipients };
  }

  private async email(
    user: AuthUser,
    row: FullRow,
    dto: SendQuotationDto,
    to: string[],
    content: Buffer,
  ): Promise<void> {
    const message = quotationEmail(dto.subject, dto.message);
    try {
      await this.mail.send({
        to: to.join(', '),
        subject: message.subject,
        text: message.text,
        html: message.html,
        attachments: [
          {
            filename: `${row.number}-v${row.version}.pdf`,
            content,
            contentType: 'application/pdf',
          },
        ],
        replyTo: user.email,
        ...(dto.copyMe === true ? { bcc: user.email } : {}),
      });
    } catch (error) {
      this.logger.error(
        `[quotations:send] mail failed quotation=${row.id}: ${describeMailError(error)}`,
      );
      throw new BadGatewayException(MSG_MAIL_FAILED);
    }
  }

  private async settleWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    result: {
      key: string | null;
      lease: Date | null;
      byEmail: boolean;
      resend: boolean;
      recipients: Recipient[];
    },
  ): Promise<QuotationDetail> {
    const { row, facts, deal } = await this.lockSeries(tx, user, id);
    const now = new Date();
    if (result.resend && row.status !== 'SENT') {
      throw new ConflictException(MSG_VERSION);
    }
    if (!result.resend) {
      if (
        row.status !== 'DRAFT' ||
        row.sendStartedAt === null ||
        result.lease === null ||
        row.sendStartedAt.getTime() !== result.lease.getTime() ||
        result.key === null
      ) {
        throw new ConflictException(MSG_VERSION);
      }
      if (facts.acceptedVersion !== null) {
        throw new ConflictException(MSG_OTHER_ACCEPTED);
      }
      if (!(await this.cleanup.settleWithin(tx, result.key))) {
        // The job took it during a very slow send: the content may be gone.
        throw new InternalServerErrorException(MSG_SEND_FAILED);
      }
      await tx.quotation.update({
        where: { id },
        data: {
          status: 'SENT',
          sentAt: now,
          sentById: user.id,
          sentByEmail: result.byEmail,
          pdfStorageKey: result.key,
          sendStartedAt: null,
        },
        select: { id: true },
      });
      const older = await tx.quotation.findMany({
        where: {
          companyId: user.companyId,
          dealId: row.dealId,
          status: 'SENT',
          id: { not: id },
        },
        select: { id: true },
      });
      for (const previous of older) {
        await tx.quotation.update({
          where: { id: previous.id },
          data: { status: 'SUPERSEDED', supersededAt: now },
          select: { id: true },
        });
      }
      await this.audit.record(
        tx,
        user,
        older.map((previous) => ({
          action: 'quotation.superseded' as const,
          entityId: previous.id,
        })),
      );
    }
    await this.audit.record(tx, user, [
      {
        action: 'quotation.sent',
        entityId: id,
        after: {
          byEmail: result.byEmail,
          contactIds: result.recipients.map((recipient) => recipient.id),
          resend: result.resend,
          total: row.total.toFixed(2),
          vatRate: row.vatRate.toFixed(2),
        },
      },
    ]);
    if (result.byEmail) {
      await this.logEmailActivity(tx, user, row, deal, result.recipients, now);
    }
    return this.readWithin(tx, user, id);
  }

  /** The deal's timeline entry, only for a sender who may add one; the quotation itself keeps the record. */
  private async logEmailActivity(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    row: FullRow,
    deal: QuotationDealFacts,
    recipients: Recipient[],
    now: Date,
  ): Promise<void> {
    const may =
      hasPermission(user, PermissionModule.ACTIVITIES, 'create') &&
      hasPermission(user, DEALS, 'edit') &&
      isInScope(user, DEALS, deal.ownerId) &&
      !deal.archived;
    if (!may) return;
    await this.activities.addWithin(
      tx,
      user,
      { entity: 'DEALS', id: row.dealId },
      {
        type: 'EMAIL',
        subject: `Quotation ${formatVersion(row.number, row.version)} sent`,
        body: `Sent to ${recipients.map((recipient) => recipient.name).join(', ')}`,
        date: companyDay(now, user.company.timezone),
        time: companyClock(now, user.company.timezone),
      },
    );
  }

  /** After a failed send: clear the lease and settle the stored content. Never throws. */
  private async undoIssue(
    user: AuthUser,
    id: string,
    lease: Date | null,
    reserved: string | null,
  ): Promise<void> {
    if (lease !== null) {
      try {
        await this.prisma.quotation.updateMany({
          where: {
            id,
            companyId: user.companyId,
            status: 'DRAFT',
            sendStartedAt: lease,
          },
          data: { sendStartedAt: null },
        });
      } catch (error) {
        this.logger.error(
          `[quotations:send] could not clear the lease quotation=${id}: ${describeError(error)}`,
        );
      }
    }
    if (reserved === null) return;
    const key = reserved;
    await settleFailedUpload(
      this.cleanup,
      key,
      () =>
        this.prisma.quotation.findFirst({
          where: { id, pdfStorageKey: key },
          select: { id: true },
        }),
      (error) => {
        this.logger.error(
          `[quotations:send] could not settle the pdf quotation=${id}: ${describeError(error)}`,
        );
      },
    );
  }

  // --- helpers ---------------------------------------------------------------

  /**
   * Lock order: the deal, then every quotation row of the deal by version,
   * then the full row in the reader's scope (404 when it is out of scope).
   */
  private async lockSeries(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<{
    row: FullRow;
    facts: QuotationFacts;
    deal: QuotationDealFacts;
  }> {
    const companyId = user.companyId;
    const probe = await tx.quotation.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { dealId: true },
    });
    if (!probe) throw new NotFoundException(MSG_NOT_FOUND);
    const deal = await this.deals.lockForQuotationWrite(
      tx,
      companyId,
      probe.dealId,
    );
    if (deal === null) throw new NotFoundException(MSG_NOT_FOUND);
    await tx.$queryRaw`
      SELECT "id" FROM "Quotation"
      WHERE "dealId" = ${probe.dealId}::uuid AND "companyId" = ${companyId}::uuid
      ORDER BY "version" FOR UPDATE`;
    const row = await tx.quotation.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: FULL,
    });
    if (!row) throw new NotFoundException(MSG_NOT_FOUND);
    return { row, facts: this.factsOf(row, new Date()), deal };
  }

  private factsOf(row: FullRow, now: Date): QuotationFacts {
    const series = row.deal.quotations;
    return {
      status: row.status,
      version: row.version,
      latestVersion: Math.max(...series.map((entry) => entry.version)),
      validUntil: dateOnly(row.validUntil),
      sending: leaseActive(row.sendStartedAt, now),
      itemCount: row.items.length,
      deal: {
        archived: row.deal.archivedAt !== null,
        stageType: row.deal.stage.type,
      },
      acceptedVersion:
        series.find((entry) => entry.status === 'ACCEPTED')?.version ?? null,
      draftVersion:
        series.find((entry) => entry.status === 'DRAFT')?.version ?? null,
    };
  }

  private async insertItems(
    tx: Prisma.TransactionClient,
    companyId: string,
    quotationId: string,
    lines: DraftLine[],
    totals: QuotationTotals,
    rate: string,
  ): Promise<void> {
    await tx.quotationItem.createMany({
      data: lines.map((line, position) => {
        const worked = totals.lines[position];
        if (worked === undefined) throw new Error('Line totals missing');
        return {
          companyId,
          quotationId,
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
          vatRate: rate,
          netAmount: worked.net,
          vatAmount: worked.vat,
          totalAmount: worked.total,
        };
      }),
    });
  }

  private async readWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<QuotationDetail> {
    const row = await tx.quotation.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: FULL,
    });
    if (!row) throw new NotFoundException(MSG_NOT_FOUND);
    return this.toDetail(tx, user, row);
  }

  /** QUOTATIONS scope, applied to the deal's owner. */
  private scopeWhere(user: AuthUser): Prisma.QuotationWhereInput {
    return {
      companyId: user.companyId,
      deal: ownerScope(user, MODULE, 'ownerId'),
    };
  }

  private async documentOf(
    user: AuthUser,
    row: FullRow,
    draft: boolean,
  ): Promise<ReturnType<typeof buildQuotationDocument>> {
    const [profile, logo] = await Promise.all([
      this.settings.companyProfile(user.companyId),
      this.settings.logoBytes(user.companyId),
    ]);
    return buildQuotationDocument({
      source: {
        number: row.number,
        version: row.version,
        currency: row.currency,
        billingInterval: row.billingInterval,
        validUntil: dateOnly(row.validUntil),
        attentionName: row.attentionName,
        terms: row.terms,
        vatRate: row.vatRate,
        subtotal: row.subtotal,
        discountTotal: row.discountTotal,
        vatAmount: row.vatAmount,
        total: row.total,
        items: row.items.map((item) => ({
          name: item.name,
          description: item.description,
          includes: readIncludes(item.includes),
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          vatMode: item.vatMode,
          discount: item.discount,
          netAmount: item.netAmount,
          vatAmount: item.vatAmount,
          totalAmount: item.totalAmount,
        })),
      },
      profile,
      logo,
      clientName: row.deal.account.name,
      issuedOn: companyDay(row.sentAt ?? new Date(), user.company.timezone),
      draft,
    });
  }

  private async readStored(key: string, id: string): Promise<Buffer> {
    try {
      const opened = await this.storage.open(key);
      const chunks: Buffer[] = [];
      for await (const chunk of opened.stream as AsyncIterable<
        Buffer | string
      >) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      return Buffer.concat(chunks);
    } catch (error) {
      this.logger.error(
        `[quotations:pdf] stored pdf unreadable quotation=${id}: ${describeStorageError(error)}`,
      );
      throw new InternalServerErrorException(MSG_PDF_MISSING);
    }
  }

  private toListItem(user: AuthUser, row: ListRow): QuotationListItem {
    return {
      id: row.id,
      number: row.number,
      version: row.version,
      status: row.status,
      deal: this.dealRef(user, row.deal),
      currency: row.currency,
      billingInterval: row.billingInterval,
      total: row.total.toFixed(currencyDecimals(row.currency) ?? 2),
      validUntil: dateOnly(row.validUntil),
      sentAt: row.sentAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      isLatest: row.revisedTo === null,
    };
  }

  private dealRef(user: AuthUser, deal: ListRow['deal']): QuotationDealRef {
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

  private async toDetail(
    db: Pick<Prisma.TransactionClient, 'service' | 'servicePackage'>,
    user: AuthUser,
    row: FullRow,
  ): Promise<QuotationDetail> {
    const places = currencyDecimals(row.currency) ?? 2;
    const refs = await this.catalog.refs(
      user.companyId,
      {
        serviceIds: row.items.flatMap((i) =>
          i.serviceId ? [i.serviceId] : [],
        ),
        packageIds: row.items.flatMap((i) =>
          i.packageId ? [i.packageId] : [],
        ),
      },
      db,
    );
    const items = row.items.map((item): QuotationLine => {
      const ref =
        item.serviceId !== null
          ? refs.services.get(item.serviceId)
          : item.packageId !== null
            ? refs.packages.get(item.packageId)
            : undefined;
      const gross = item.quantity.mul(item.unitPrice).toFixed(places);
      return {
        id: item.id,
        kind: kindOf(item),
        catalogId: item.serviceId ?? item.packageId,
        catalogArchived: ref?.archived ?? false,
        name: item.name,
        description: item.description,
        includes: readIncludes(item.includes),
        quantity: item.quantity.toFixed(2),
        unitPrice: item.unitPrice.toFixed(places),
        vatMode: item.vatMode,
        discount: item.discount.toFixed(places),
        totals: {
          gross,
          net: item.netAmount.toFixed(places),
          vat: item.vatAmount.toFixed(places),
          total: item.totalAmount.toFixed(places),
        },
      };
    });
    const now = new Date();
    const facts = this.factsOf(row, now);
    return {
      ...this.toListItem(user, row),
      attentionName: row.attentionName,
      terms: row.terms,
      vatRate: row.vatRate.toFixed(2),
      subtotal: row.subtotal.toFixed(places),
      discountTotal: row.discountTotal.toFixed(places),
      vatAmount: row.vatAmount.toFixed(places),
      items,
      revisedFromId: row.revisedFromId,
      createdBy: row.createdBy,
      sentBy: row.sentBy,
      sentByEmail: row.sentByEmail,
      decidedAt: row.decidedAt?.toISOString() ?? null,
      decidedBy: row.decidedBy,
      decisionNote: row.decisionNote,
      expiredAt: row.expiredAt?.toISOString() ?? null,
      supersededAt: row.supersededAt?.toISOString() ?? null,
      sending: facts.sending,
      updatedAt: row.updatedAt.toISOString(),
      actions: quotationActions(
        facts,
        {
          create: hasPermission(user, MODULE, 'create'),
          edit: hasPermission(user, MODULE, 'edit'),
          delete: hasPermission(user, MODULE, 'delete'),
          send: hasPermission(user, MODULE, 'send'),
        },
        companyDay(now, user.company.timezone),
      ),
    };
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
      if (targets.includes('accepted')) {
        return new ConflictException(MSG_OTHER_ACCEPTED);
      }
      if (targets.includes('draft'))
        return new ConflictException(MSG_HAS_DRAFT);
      return new ConflictException(MSG_BUSY);
    }
    if (isDeadlock(error)) return new ConflictException(MSG_BUSY);
    this.logger.error(`[quotations:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
