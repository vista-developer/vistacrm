import {
  UnprocessableEntityException,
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
import { BrandingService } from '../branding/branding.service';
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
import { isInScope } from '../common/authorization/owner-scope';
import { addLocalDays, companyClock, companyDay } from '../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  QUOTATION_NUMBER_ATTEMPTS,
  QUOTATION_NUMBER_MAX,
  QUOTATION_PDF_MAX_BYTES,
} from '../common/constants';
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
import {
  readQuotationContent,
  type QuotationContent,
} from '../document-html/content';
import { DealsService } from '../deals/deals.service';
import type { QuotationDealFacts } from '../deals/deals.types';
import {
  PermissionModule,
  Prisma,
  type BrandImageKind,
} from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import {
  fillPlaceholders,
  quotationEmail,
} from '../mail/templates/quotation.template';
import { longDate } from '../document-html/format';
import { PdfService } from '../pdf/pdf.service';
import { QuotationTemplatesService } from '../quotation-templates/quotation-templates.service';
import { copyForRevision } from '../quotation-templates/quotation-snapshot';
import { PrismaService } from '../prisma/prisma.service';
import { currencyDecimals } from '../settings/currencies';
import type { QuotationSettingsDto } from '../settings/dto/quotation-settings.dto';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import { settleFailedUpload } from '../storage/settle-upload';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../storage/storage.types';
import { StoredContentRegistry } from '../storage/stored-content.registry';
import type { ListQuotationsDto } from './dto/list-quotations.dto';
import type {
  ApplyQuotationTemplateDto,
  CreateQuotationDto,
  DecideQuotationDto,
  PreviewQuotationTotalsDto,
  QuotationLineDto,
  SendQuotationDto,
  UpdateQuotationDto,
  UpdateQuotationLinkDto,
} from './dto/quotation-fields.dto';
import {
  applyOverrides,
  documentView,
  imagesOf,
  pdfFileName,
  SLOT_KIND,
  withLegacyTerms,
} from './quotation-content';
import type { DocumentView } from '../document-html/types';
import { buildQuotationDocument } from './quotation-document';
import { acceptWithin, lockSeriesById } from './quotation-decision';
import {
  dateOnly,
  factsOf,
  FULL,
  LIST,
  quotationScope,
  toDate,
  type FullRow,
  type ItemRow,
  type ListRow,
} from './quotation-rows';
import { QuotationLinksService } from './online/quotation-links.service';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import type { PaymentRow } from '../online-payments/online-payments.types';
import { badgeOf, type PaymentBadge } from '../online-payments/payment-views';
import { SignedCopyService } from './online/signed-copy.service';
import type { UploadedFileData } from '../attachments/attachments.types';
import {
  allocateNumberValue,
  formatNumber,
  peekNumberValue,
  periodOf,
} from '../common/numbering';
import {
  MSG_FROZEN,
  MSG_OTHER_ACCEPTED,
  assertCanCreate,
  assertCanDecide,
  assertCanEdit,
  assertCanRevise,
  assertCanSend,
  quotationActions,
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
  QuotationOnline,
  QuotationPayment,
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
const MSG_NUMBER_TAKEN =
  'The next quotation number is already used. Change the numbering in Settings > Quotations';
const MSG_NUMBER_LONG =
  'The quotation number is too long. Shorten the numbering in Settings > Quotations';
const MSG_PDF_TOO_LARGE =
  'The PDF is larger than 15 MB. Use smaller images in the template';
const MSG_CONTENT_DAMAGED = 'The quotation document could not be read';
const MSG_LOAD_FAILED = 'Failed to load quotations';
const MSG_SAVE_FAILED = 'Failed to save the quotation';
const MSG_SETTINGS_FAILED = 'Failed to load the quotation settings';

const MODULE = PermissionModule.QUOTATIONS;
const SUBJECT_KIND = 'QUOTATION' as const;
const DEALS = PermissionModule.DEALS;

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
    private readonly templates: QuotationTemplatesService,
    private readonly branding: BrandingService,
    private readonly mail: MailService,
    private readonly cleanup: FileCleanupService,
    private readonly stored: StoredContentRegistry,
    private readonly links: QuotationLinksService,
    private readonly signedCopies: SignedCopyService,
    private readonly notifications: NotificationsService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly payments: OnlinePaymentsService,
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
          where: {
            OR: [{ pdfStorageKey: storageKey }, { htmlStorageKey: storageKey }],
          },
          select: { id: true },
        })) !== null ||
        // The signed copies (plan 19b, 5.6): without these the clean-up job
        // would delete what a client signed.
        (await this.prisma.quotationSignature.findFirst({
          where: { signedPdfStorageKey: storageKey },
          select: { id: true },
        })) !== null ||
        (await this.prisma.quotationSignedFile.findFirst({
          where: { storageKey },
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
        items: await this.listItems(user, rows),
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
        items: await this.listItems(user, rows),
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
        canLink:
          hasPermission(user, MODULE, 'send') &&
          (row.status === 'DRAFT' || row.htmlStorageKey !== null),
        onlinePayment: this.payments.mode,
        allowPayment: await this.links.defaultAllowPayment(user.companyId, id),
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
      const filename = pdfFileName(row.number, row.version);
      this.logger.log(`[quotations:pdf] actor=${user.id} quotation=${id}`);
      if (row.status === 'DRAFT') {
        const { pdf } = await this.renderRow(user, row, true);
        return { content: pdf, filename };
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
    read: Omit<QuotationSettings, 'nextNumber' | 'nextSequence'>,
  ): Promise<QuotationSettings> {
    const now = new Date();
    const period = periodOf(now, user.company.timezone, read.resetEvery);
    const value = await peekNumberValue(this.prisma, user.companyId, period);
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

  // --- writes ----------------------------------------------------------------

  async create(
    user: AuthUser,
    dealId: string,
    dto: CreateQuotationDto,
  ): Promise<QuotationDetail> {
    try {
      const detail = await this.write((tx) =>
        this.createWithin(tx, user, dealId, dto.templateId ?? null),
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
    templateId: string | null,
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

    // The template row, then its images, are share-locked here (plan 19a, 5.5).
    const snapshot = await this.templates.snapshotFor(tx, user, templateId, {
      billingInterval: deal.billingInterval,
      currency: deal.currency,
      keepFields: null,
    });

    const number = await this.takeNumber(
      tx,
      user,
      setting,
      snapshot.numberPrefix,
      now,
    );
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
        templateId: snapshot.templateId,
        content: snapshot.content,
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
    await this.insertImages(
      tx,
      companyId,
      created.id,
      (Object.keys(SLOT_KIND) as (keyof typeof SLOT_KIND)[]).flatMap((slot) => {
        const imageId = snapshot.images[slot];
        return imageId === null ? [] : [{ slot: SLOT_KIND[slot], imageId }];
      }),
    );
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
          templateId: snapshot.templateId,
        },
      },
    ]);
    return this.readWithin(tx, user, created.id);
  }

  /**
   * The next free number: one counter per company and period, shared by every
   * prefix. A value whose formatted number is already used is skipped.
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
    templatePrefix: string | null,
    now: Date,
  ): Promise<string> {
    const companyId = user.companyId;
    const day = companyDay(now, user.company.timezone);
    const period = periodOf(now, user.company.timezone, setting.resetEvery);
    for (let attempt = 0; attempt < QUOTATION_NUMBER_ATTEMPTS; attempt += 1) {
      const value = await allocateNumberValue(tx, companyId, period);
      const candidate = formatNumber(
        {
          pattern: setting.numberPattern,
          prefix: templatePrefix ?? setting.prefix,
          digits: setting.sequenceDigits,
        },
        day,
        value,
      );
      if (candidate.length > QUOTATION_NUMBER_MAX) {
        throw new ConflictException(MSG_NUMBER_LONG);
      }
      const taken = await tx.quotation.findFirst({
        where: { companyId, number: candidate },
        select: { id: true },
      });
      if (taken === null) return candidate;
    }
    throw new ConflictException(MSG_NUMBER_TAKEN);
  }

  private async insertImages(
    tx: Prisma.TransactionClient,
    companyId: string,
    quotationId: string,
    images: { slot: BrandImageKind; imageId: string }[],
  ): Promise<void> {
    if (images.length === 0) return;
    await tx.quotationImage.createMany({
      data: images.map((image) => ({
        quotationId,
        companyId,
        slot: image.slot,
        brandImageId: image.imageId,
      })),
    });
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
    const stored = readQuotationContent(row.content);
    if (stored === null) {
      this.logger.error(
        `[quotations:update] content unreadable quotation=${id}`,
      );
      throw new InternalServerErrorException(MSG_CONTENT_DAMAGED);
    }
    const overridden = applyOverrides(stored, dto);
    // Packages are priced for the interval and currency the draft has now.
    const content = await this.templates.refreshPackages(
      tx,
      companyId,
      overridden.content,
      billingInterval,
      currency,
    );

    await tx.quotationItem.deleteMany({ where: { quotationId: id } });
    await this.insertItems(tx, companyId, id, lines, totals, rate);
    await tx.quotation.update({
      where: { id },
      data: {
        currency,
        billingInterval,
        validUntil: toDate(validUntil),
        attentionName,
        content: content,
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
    note(
      'serviceTitle',
      stored.fields.serviceTitle,
      content.fields.serviceTitle,
    );
    note(
      'contractPeriod',
      stored.fields.contractPeriod,
      content.fields.contractPeriod,
    );
    if (overridden.changed.length > 0) {
      after.changedSections = overridden.changed;
    }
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

  /**
   * Changes the template of a draft: its copy of the template, packages and
   * images are replaced; the lines, dates, currency and attention stay. The
   * service title and contract period stay when the quotation has them.
   */
  async applyTemplate(
    user: AuthUser,
    id: string,
    dto: ApplyQuotationTemplateDto,
    ifMatch: string | undefined,
  ): Promise<QuotationDetail> {
    if (ifMatch === undefined) {
      throw new HttpException(
        MSG_VERSION_REQUIRED,
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    try {
      const detail = await this.write(async (tx) => {
        const { row, facts } = await this.lockSeries(tx, user, id);
        if (!sameVersion(ifMatch, row.updatedAt)) {
          throw new PreconditionFailedException(MSG_VERSION);
        }
        assertCanEdit(facts);
        const stored = readQuotationContent(row.content);
        if (stored === null) {
          throw new InternalServerErrorException(MSG_CONTENT_DAMAGED);
        }
        const snapshot = await this.templates.snapshotFor(
          tx,
          user,
          dto.templateId,
          {
            billingInterval: row.billingInterval,
            currency: row.currency,
            keepFields: stored.fields,
          },
        );
        await tx.quotationImage.deleteMany({
          where: { quotationId: id, slot: { not: 'LOGO' } },
        });
        await this.insertImages(
          tx,
          user.companyId,
          id,
          (Object.keys(SLOT_KIND) as (keyof typeof SLOT_KIND)[]).flatMap(
            (slot) => {
              const imageId = snapshot.images[slot];
              return imageId === null
                ? []
                : [{ slot: SLOT_KIND[slot], imageId }];
            },
          ),
        );
        await tx.quotation.update({
          where: { id },
          data: {
            templateId: snapshot.templateId,
            content: snapshot.content,
          },
          select: { id: true },
        });
        await this.audit.record(tx, user, [
          {
            action: 'quotation.updated',
            entityId: id,
            before: { templateId: row.templateId },
            after: { templateId: snapshot.templateId },
          },
        ]);
        return this.readWithin(tx, user, id);
      });
      this.logger.log(
        `[quotations:changeTemplate] actor=${user.id} quotation=${id}`,
      );
      return detail;
    } catch (error) {
      throw this.fail('changeTemplate', error, MSG_SAVE_FAILED);
    }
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
        const copy = await this.copyOfDocument(tx, user, row);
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
            templateId: copy.templateId,
            content: copy.content,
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
        await this.insertImages(tx, user.companyId, created.id, copy.images);
        await this.audit.record(tx, user, [
          {
            action: 'quotation.created',
            entityId: created.id,
            after: {
              templateId: copy.templateId,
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

  /**
   * The document a revision starts from: the content of the version revised
   * (frozen reset) with its template and images, except the logo. A version
   * sent before plan 19a has no content: it starts from the default template
   * with its old terms as paragraphs.
   */
  private async copyOfDocument(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    row: FullRow,
  ): Promise<{
    templateId: string | null;
    content: QuotationContent;
    images: { slot: BrandImageKind; imageId: string }[];
  }> {
    const stored = readQuotationContent(row.content);
    if (stored !== null) {
      return {
        templateId: row.templateId,
        content: copyForRevision(stored),
        images: row.images
          .filter((image) => image.slot !== 'LOGO')
          .map((image) => ({ slot: image.slot, imageId: image.brandImageId })),
      };
    }
    if (row.content !== null) {
      throw new InternalServerErrorException(MSG_CONTENT_DAMAGED);
    }
    const snapshot = await this.templates.snapshotFor(tx, user, null, {
      billingInterval: row.billingInterval,
      currency: row.currency,
      keepFields: null,
    });
    return {
      templateId: snapshot.templateId,
      content: withLegacyTerms(snapshot.content, row.terms),
      images: (Object.keys(SLOT_KIND) as (keyof typeof SLOT_KIND)[]).flatMap(
        (slot) => {
          const imageId = snapshot.images[slot];
          return imageId === null ? [] : [{ slot: SLOT_KIND[slot], imageId }];
        },
      ),
    };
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
        if (dto.status === 'ACCEPTED') {
          const accepted = await acceptWithin(
            tx,
            {
              deals: this.deals,
              audit: this.audit,
              notifications: this.notifications,
            },
            {
              row: { id, companyId: user.companyId, dealId: row.dealId },
              now: new Date(),
              by: { via: 'STAFF', actor: user, note },
            },
          );
          if (!accepted) throw new ConflictException(MSG_VERSION);
        } else {
          const written = await tx.quotation.updateMany({
            where: { id, status: 'SENT' },
            data: {
              status: dto.status,
              decidedAt: new Date(),
              decidedVia: 'STAFF',
              decidedById: user.id,
              decisionNote: note,
            },
          });
          if (written.count !== 1) throw new ConflictException(MSG_VERSION);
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
    const reserved: string[] = [];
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
      let htmlKey: string | null = row.htmlStorageKey;
      if (resend) {
        if (key === null) {
          throw new InternalServerErrorException(MSG_PDF_MISSING);
        }
        content = await this.readStored(key, id);
      } else {
        const rendered = await this.renderRow(user, row, false);
        content = rendered.pdf;
        if (content.length > QUOTATION_PDF_MAX_BYTES) {
          throw new UnprocessableEntityException(MSG_PDF_TOO_LARGE);
        }
        const base = `documents/${user.companyId}/quotation/${id}/${randomUUID()}`;
        key = `${base}.pdf`;
        htmlKey = `${base}.html`;
        await this.cleanup.expect(key);
        reserved.push(key);
        await this.cleanup.expect(htmlKey);
        reserved.push(htmlKey);
        try {
          await this.storage.save(key, content, 'application/pdf');
          await this.storage.save(
            htmlKey,
            Buffer.from(rendered.html, 'utf8'),
            'text/html',
          );
        } catch (error) {
          this.logger.error(
            `[quotations:${method}] storage write failed quotation=${id}: ${describeStorageError(error)}`,
          );
          throw new InternalServerErrorException(MSG_SEND_FAILED);
        }
      }
      if (dto !== null) {
        await this.email(
          user,
          row,
          dto,
          claimed.emails,
          content,
          claimed.linkId === null ? null : this.links.urlOf(claimed.linkId),
          claimed.allowPayment && this.payments.canPay(row.total, row.currency),
        );
      }

      // Step B.
      const detail = await this.write((tx) =>
        this.settleWithin(tx, user, id, {
          key: resend ? null : key,
          htmlKey: resend ? null : htmlKey,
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
    /** The active link, made here when there is none; null when the email carries none. */
    linkId: string | null;
    /** The staff switch of that link; false when there is none. */
    allowPayment: boolean;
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
    // The URL exists before the email goes out. It answers 404 until step B
    // marks the version SENT, and a failed send leaves it for the next try.
    // Versions sent before plan 19a have no stored document, so no link.
    const wantsLink = dto === null || dto.includeLink !== false;
    const linkId =
      wantsLink && (row.status === 'DRAFT' || row.htmlStorageKey !== null)
        ? await this.links.ensureWithin(
            tx,
            user,
            id,
            dto === null ? undefined : dto.allowPayment,
          )
        : null;
    const allowPayment =
      linkId !== null && (await this.links.allowsPaymentWithin(tx, linkId));
    if (row.status !== 'DRAFT') {
      return { lease: null, emails, recipients, linkId, allowPayment };
    }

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
    const frozen = await this.freeze(tx, user, row);
    const lease = new Date();
    await tx.quotation.update({
      where: { id },
      data: {
        content: frozen,
        vatRate: rate,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        vatAmount: totals.vatAmount,
        total: totals.total,
        sendStartedAt: lease,
      },
      select: { id: true },
    });
    return { lease, emails, recipients, linkId, allowPayment };
  }

  /**
   * Step A of a send: the content gets today's seller, client and date, its
   * packages are priced again, and the logo row points at the current logo.
   */
  private async freeze(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    row: FullRow,
  ): Promise<QuotationContent> {
    const companyId = user.companyId;
    const stored = readQuotationContent(row.content);
    if (stored === null) {
      this.logger.error(
        `[quotations:send] content unreadable quotation=${row.id}`,
      );
      throw new InternalServerErrorException(MSG_CONTENT_DAMAGED);
    }
    const priced = await this.templates.refreshPackages(
      tx,
      companyId,
      stored,
      row.billingInterval,
      row.currency,
    );
    const [profile, logoId] = await Promise.all([
      this.settings.companyProfile(companyId, tx),
      this.settings.currentLogoImageId(companyId, tx),
    ]);
    // The logo image is share-locked so it cannot be deleted before the send settles.
    const logo =
      logoId === null
        ? null
        : await this.branding.lockLogoWithin(tx, companyId, logoId);
    await tx.quotationImage.deleteMany({
      where: { quotationId: row.id, slot: 'LOGO' },
    });
    await this.insertImages(
      tx,
      companyId,
      row.id,
      logo === null ? [] : [{ slot: 'LOGO', imageId: logo }],
    );
    return {
      ...priced,
      frozen: {
        seller: { ...profile, addressLines: [...profile.addressLines] },
        client: {
          name: row.deal.account.name,
          city: row.deal.account.city,
          country: row.deal.account.country,
        },
        issuedOn: companyDay(new Date(), user.company.timezone),
      },
    };
  }

  private async email(
    user: AuthUser,
    row: FullRow,
    dto: SendQuotationDto,
    to: string[],
    content: Buffer,
    link: string | null,
    payOnline: boolean,
  ): Promise<void> {
    const message = quotationEmail(dto.subject, dto.message, link, payOnline);
    try {
      await this.mail.send({
        to: to.join(', '),
        subject: message.subject,
        text: message.text,
        html: message.html,
        attachments: [
          {
            filename: pdfFileName(row.number, row.version),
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
      htmlKey: string | null;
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
        result.key === null ||
        result.htmlKey === null
      ) {
        throw new ConflictException(MSG_VERSION);
      }
      if (facts.acceptedVersion !== null) {
        throw new ConflictException(MSG_OTHER_ACCEPTED);
      }
      if (
        !(await this.cleanup.settleWithin(tx, result.key)) ||
        !(await this.cleanup.settleWithin(tx, result.htmlKey))
      ) {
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
          htmlStorageKey: result.htmlKey,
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
    reserved: readonly string[],
  ): Promise<void> {
    if (lease !== null) {
      try {
        const removedKey = await this.prisma.$transaction(async (tx) => {
          const cleared = await tx.quotation.updateMany({
            where: {
              id,
              companyId: user.companyId,
              status: 'DRAFT',
              sendStartedAt: lease,
            },
            data: { sendStartedAt: null },
          });
          if (cleared.count !== 1) return null;
          // The frozen copy and the logo row only belong to a send that happened.
          const current = await tx.quotation.findUnique({
            where: { id },
            select: { content: true },
          });
          const content = readQuotationContent(current?.content ?? null);
          if (content !== null && content.frozen !== null) {
            await tx.quotation.update({
              where: { id },
              data: {
                content: {
                  ...content,
                  frozen: null,
                },
              },
              select: { id: true },
            });
          }
          const logoRow = await tx.quotationImage.findFirst({
            where: { quotationId: id, slot: 'LOGO' },
            select: { brandImageId: true },
          });
          await tx.quotationImage.deleteMany({
            where: { quotationId: id, slot: 'LOGO' },
          });
          // A replaced logo that nothing else uses must not stay behind.
          if (logoRow === null) return null;
          const currentLogo = await this.settings.currentLogoImageId(
            user.companyId,
            tx,
          );
          if (currentLogo === logoRow.brandImageId) return null;
          return this.branding.deleteIfUnusedWithin(
            tx,
            user.companyId,
            logoRow.brandImageId,
          );
        }, DEFAULT_TX_OPTIONS);
        await this.branding.removeContent(removedKey);
      } catch (error) {
        this.logger.error(
          `[quotations:send] could not clear the lease quotation=${id}: ${describeError(error)}`,
        );
      }
    }
    for (const key of reserved) {
      await settleFailedUpload(
        this.cleanup,
        key,
        () =>
          this.prisma.quotation.findFirst({
            where: {
              id,
              OR: [{ pdfStorageKey: key }, { htmlStorageKey: key }],
            },
            select: { id: true },
          }),
        (error) => {
          this.logger.error(
            `[quotations:send] could not settle a stored file quotation=${id}: ${describeError(error)}`,
          );
        },
      );
    }
  }

  // --- the online link and signed copies (plan 19b) ------------------------------

  /** Makes a link, or replaces the active one (the old one stops working). */
  async createLink(user: AuthUser, id: string): Promise<QuotationDetail> {
    try {
      await this.links.replace(user, id);
      // The old link is dead: a checkout it opened is closed (best effort, never throws).
      await this.payments.closeOpen(user.companyId, { kind: SUBJECT_KIND, id });
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('link', error, MSG_SAVE_FAILED);
    }
  }

  /** Turns the link off. Safe to repeat. */
  async turnOffLink(user: AuthUser, id: string): Promise<QuotationDetail> {
    try {
      await this.links.turnOff(user, id);
      await this.payments.closeOpen(user.companyId, { kind: SUBJECT_KIND, id });
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('link', error, MSG_SAVE_FAILED);
    }
  }

  /** Staff switch: let the client pay online, or not (bank transfer). */
  async updateLink(
    user: AuthUser,
    id: string,
    dto: UpdateQuotationLinkDto,
  ): Promise<QuotationDetail> {
    try {
      await this.links.setAllowPayment(user, id, dto.allowPayment);
      if (!dto.allowPayment) {
        // An open checkout is closed after the commit; a paid or confirming one stays.
        await this.payments.closeOpen(user.companyId, {
          kind: SUBJECT_KIND,
          id,
        });
      }
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('link', error, MSG_SAVE_FAILED);
    }
  }

  async addSignedCopy(
    user: AuthUser,
    id: string,
    file: UploadedFileData | undefined,
  ): Promise<QuotationDetail> {
    try {
      await this.signedCopies.addOffline(user, id, file);
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('signedCopy', error, MSG_SAVE_FAILED);
    }
  }

  async openSignedCopy(
    user: AuthUser,
    id: string,
  ): ReturnType<SignedCopyService['open']> {
    try {
      return await this.signedCopies.open(user, id);
    } catch (error) {
      throw this.fail('signedCopy', error, MSG_LOAD_FAILED);
    }
  }

  // --- helpers ---------------------------------------------------------------

  /**
   * Lock order: the deal, then every quotation row of the deal by version,
   * then the full row in the reader's scope (404 when it is out of scope).
   */
  private lockSeries(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): ReturnType<typeof lockSeriesById> {
    return lockSeriesById(
      tx,
      this.deals,
      user.companyId,
      id,
      this.scopeWhere(user),
    );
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
    return quotationScope(user);
  }

  /** Builds the document of the row, loads its images, and prints it. */
  private async renderRow(
    user: AuthUser,
    row: FullRow,
    draft: boolean,
  ): Promise<{ pdf: Buffer; html: string }> {
    const view = await this.documentOf(user, row, draft);
    const assets = await this.branding.assetsFor(
      user.companyId,
      Object.values(view.images),
    );
    return this.pdf.renderSalesDocument(view, assets);
  }

  private async documentOf(
    user: AuthUser,
    row: FullRow,
    draft: boolean,
  ): Promise<DocumentView> {
    const content = readQuotationContent(row.content);
    if (content === null) {
      this.logger.error(
        `[quotations:pdf] content unreadable quotation=${row.id}`,
      );
      throw new InternalServerErrorException(MSG_CONTENT_DAMAGED);
    }
    const [profile, currentLogo] = await Promise.all([
      this.settings.companyProfile(user.companyId),
      this.settings.currentLogoImageId(user.companyId),
    ]);
    // A draft shows today's logo; the send render reads the one step A set.
    const logoId = draft
      ? currentLogo
      : (row.images.find((image) => image.slot === 'LOGO')?.brandImageId ??
        null);
    return buildQuotationDocument({
      source: {
        number: row.number,
        version: row.version,
        currency: row.currency,
        billingInterval: row.billingInterval,
        validUntil: dateOnly(row.validUntil),
        attentionName: row.attentionName,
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
      content,
      profile,
      client: {
        name: row.deal.account.name,
        city: row.deal.account.city,
        country: row.deal.account.country,
      },
      today: companyDay(new Date(), user.company.timezone),
      images: imagesOf(row.images, logoId),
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

  /** List rows with their payment badge: one query for the whole page. */
  private async listItems(
    user: AuthUser,
    rows: ListRow[],
  ): Promise<QuotationListItem[]> {
    const attempts = await this.payments.rowsFor(
      user.companyId,
      rows.map((row) => row.id),
    );
    return rows.map((row) =>
      this.toListItem(
        user,
        row,
        badgeOf(attempts.get(row.id) ?? [], this.payments.mode),
      ),
    );
  }

  private toListItem(
    user: AuthUser,
    row: ListRow,
    payment: PaymentBadge | null,
  ): QuotationListItem {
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
      payment,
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
    const facts = factsOf(row, now);
    const attempts =
      (await this.payments.rowsFor(user.companyId, [row.id])).get(row.id) ?? [];
    return {
      ...this.toListItem(user, row, badgeOf(attempts, this.payments.mode)),
      attentionName: row.attentionName,
      terms: row.terms,
      document: ((): QuotationDetail['document'] => {
        const content = readQuotationContent(row.content);
        return content === null
          ? null
          : documentView(content, row.template?.archivedAt != null);
      })(),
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
      decidedVia: row.decidedVia,
      online: this.onlineOf(user, row, attempts),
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
        { gateway: this.payments.mode, hasLink: row.links.length > 0 },
      ),
    };
  }

  /** The online link and signature as staff see them. The URL needs QUOTATIONS send. */
  private onlineOf(
    user: AuthUser,
    row: FullRow,
    attempts: readonly PaymentRow[],
  ): QuotationOnline {
    const link = row.links[0] ?? null;
    return {
      available:
        row.htmlStorageKey !== null &&
        (row.status === 'SENT' || row.status === 'ACCEPTED'),
      link:
        link === null
          ? null
          : {
              url: hasPermission(user, MODULE, 'send')
                ? this.links.urlOf(link.id)
                : null,
              createdAt: link.createdAt.toISOString(),
              firstOpenedAt: link.firstOpenedAt?.toISOString() ?? null,
              allowPayment: link.allowPayment,
            },
      signature:
        row.signature === null
          ? null
          : {
              name: row.signature.signerName,
              jobTitle: row.signature.signerJobTitle,
              signedAt: row.signature.signedAt.toISOString(),
              ipAddress: row.signature.ipAddress,
            },
      signedFile:
        row.signedFile === null
          ? null
          : {
              fileName: row.signedFile.fileName,
              uploadedBy: row.signedFile.uploadedBy,
              uploadedAt: row.signedFile.createdAt.toISOString(),
            },
      gateway: this.payments.mode,
      payments: attempts.map((attempt) => this.paymentView(attempt)),
    };
  }

  /** One attempt as staff read it. Test attempts stay listed with `testMode`. */
  private paymentView(row: PaymentRow): QuotationPayment {
    const places = currencyDecimals(row.currency) ?? 2;
    const receivedPlaces =
      row.receivedCurrency === null
        ? places
        : (currencyDecimals(row.receivedCurrency) ?? 2);
    return {
      id: row.id,
      status: row.status,
      testMode: !row.livemode,
      amount: row.amount.toFixed(places),
      currency: row.currency,
      receivedAmount: row.receivedAmount?.toFixed(receivedPlaces) ?? null,
      receivedCurrency: row.receivedCurrency,
      issue: row.issue,
      reference: row.providerPaymentId,
      createdAt: row.createdAt.toISOString(),
      paidAt: row.paidAt?.toISOString() ?? null,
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
