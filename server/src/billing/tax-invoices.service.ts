import { UsersService } from '../users/users.service';
import {
  BadGatewayException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { ActivitiesService } from '../activities/activities.service';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import type { ReportNarrowing } from '../common/authorization/report-narrowing';
import { companyClock, companyDay } from '../common/company-time';
import {
  BILLING_FILE_MAX_BYTES,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import {
  describeError,
  describeMailError,
  describeSafeError,
  describeStorageError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import {
  cleanFileName,
  contentDisposition,
  detectFileType,
} from '../common/file-type';
import { assertAmountFits } from '../common/money';
import type { AuthUser } from '../common/types/auth-user';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import {
  ACCOUNTING_PROVIDER,
  type AccountingProvider,
} from '../integrations/accounting-provider';
import { MailService } from '../mail/mail.service';
import {
  TAX_INVOICE_DEFAULT_MESSAGE,
  TAX_INVOICE_DEFAULT_SUBJECT,
  fillTaxInvoicePlaceholders,
  taxInvoiceEmail,
} from '../mail/templates/tax-invoice.template';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import {
  describeTaxInvoiceFilters,
  TAX_INVOICE_EXPORT_SPEC,
} from './billing-export.columns';
import { BillingExportNames } from './billing-export-names.service';
import type { ExportTaxInvoicesDto } from './dto/export-billing.dto';
import { PrismaService } from '../prisma/prisma.service';
import { dateOnly, toDate } from '../sales-documents/dates';
import { currencyDecimals } from '../settings/currencies';
import { SettingsService } from '../settings/settings.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import { settleFailedUpload } from '../storage/settle-upload';
import {
  STORAGE_PROVIDER,
  StorageFileMissingError,
  type OpenedFile,
  type StorageProvider,
} from '../storage/storage.types';
import { StoredContentRegistry } from '../storage/stored-content.registry';
import { BillingCyclesService } from './billing-cycles.service';
import type {
  BillingCycleDetail,
  PaymentProofDownload,
  TaxInvoiceListRow,
  TaxInvoiceSendOptions,
  TaxInvoiceSummaryLine,
} from './billing.types';
import type { AttachTaxInvoiceDto } from './dto/attach-tax-invoice.dto';
import type {
  ListTaxInvoicesDto,
  TaxInvoiceFiltersDto,
} from './dto/list-tax-invoices.dto';
import { fixed } from './engagement-views';
import type { Paginated } from '../common/types/paginated';
import type { SendTaxInvoiceDto } from './dto/send-tax-invoice.dto';
import type { VoidDto } from './dto/void.dto';
import type { DayInvoiced } from './money-months';
import type { UploadedBytes } from './payments.service';

const BILLING = PermissionModule.BILLING;
const DEALS = PermissionModule.DEALS;
const MIN_DAY = '2000-01-01';

const MSG_CYCLE_NOT_FOUND = 'Billing period not found';
const MSG_NOT_FOUND = 'Tax invoice not found';
const MSG_NO_NUMBER = 'Enter the invoice number';
const MSG_FUTURE = 'The issue date cannot be in the future';
const MSG_OLD = 'Enter a day from the year 2000';
const MSG_PDF = 'Choose a PDF';
const MSG_EMPTY_FILE = 'The file is empty';
const MSG_TOO_BIG = 'The file is larger than 10 MB';
const MSG_RECIPIENT = 'Choose contacts of this company with an email address';
const MSG_NO_MAIL =
  'Email is not set up. Download the PDF and send it yourself';
const MSG_MAIL_FAILED = 'The email could not be sent. Try again';
const MSG_REMOVED = 'This tax invoice was removed';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_GONE = 'The file could not be found';
const MSG_LOAD_FAILED = 'Failed to load the tax invoice';
const MSG_SAVE_FAILED = 'Failed to save the tax invoice';
const MSG_LIST_FAILED = 'The tax invoices could not be loaded';
const MSG_NOT_SAVED = 'The file could not be saved';

function msgNumberUsed(number: string): string {
  return `Tax invoice ${number} is already recorded`;
}

async function readAll(opened: OpenedFile): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of opened.stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks);
}

/**
 * Tax invoices issued in Tally (plan 22, 5.10): attach the PDF and the figures
 * Tally printed, download, email, remove. The platform never makes a number;
 * the total is always worked out here with `Decimal`. Lock order: the deal,
 * then the invoice row. No storage or mail call happens inside a transaction.
 */
/** What a tax invoices list row reads (plan 26 B, BQ1). */
const TAX_INVOICE_LIST_SELECT = {
  id: true,
  invoiceNumber: true,
  issueDate: true,
  currency: true,
  subtotal: true,
  vatAmount: true,
  total: true,
  billingCycleId: true,
  billingCycle: {
    select: {
      engagement: {
        select: {
          account: { select: { id: true, name: true } },
          deal: {
            select: {
              id: true,
              title: true,
              owner: {
                select: { id: true, name: true, isActive: true },
              },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.TaxInvoiceSelect;

@Injectable()
export class TaxInvoicesService implements OnModuleInit {
  private readonly logger = new Logger(TaxInvoicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    private readonly cycles: BillingCyclesService,
    private readonly contacts: ContactsService,
    private readonly mail: MailService,
    private readonly activities: ActivitiesService,
    private readonly settings: SettingsService,
    private readonly cleanup: FileCleanupService,
    private readonly stored: StoredContentRegistry,
    @Inject(ACCOUNTING_PROVIDER)
    private readonly accounting: AccountingProvider,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly names: BillingExportNames,
    private readonly users: UsersService,
  ) {}

  onModuleInit(): void {
    // Without this the clean-up job would delete tax invoice PDFs.
    this.stored.register({
      key: 'tax-invoices',
      isUsed: async (storageKey) =>
        (await this.prisma.taxInvoice.findFirst({
          where: { storageKey },
          select: { id: true },
        })) !== null,
    });
  }

  // --- attach -------------------------------------------------------------------

  async attach(
    user: AuthUser,
    cycleId: string,
    dto: AttachTaxInvoiceDto,
    file: UploadedBytes | undefined,
  ): Promise<BillingCycleDetail> {
    const number = dto.invoiceNumber.trim();
    if (number === '') throw fieldError('invoiceNumber', MSG_NO_NUMBER);
    const today = companyDay(new Date(), user.company.timezone);
    if (dto.issueDate > today) throw fieldError('issueDate', MSG_FUTURE);
    if (dto.issueDate < MIN_DAY) throw fieldError('issueDate', MSG_OLD);
    let reserved: string | null = null;
    const invoiceId = { value: null as string | null };
    try {
      const probe = await this.probeCycle(user, cycleId);
      assertAmountFits(dto.subtotal, probe.currency, 'subtotal');
      assertAmountFits(dto.vatAmount, probe.currency, 'vatAmount');
      if (file === undefined || file.buffer.length === 0) {
        throw fieldError('file', file === undefined ? MSG_PDF : MSG_EMPTY_FILE);
      }
      if (file.buffer.length > BILLING_FILE_MAX_BYTES) {
        throw fieldError('file', MSG_TOO_BIG);
      }
      const detected = detectFileType(file.originalname, file.buffer);
      if (detected === null || detected.contentType !== 'application/pdf') {
        throw fieldError('file', MSG_PDF);
      }
      // The total is never sent by the client: it is worked out here.
      const subtotal = new Prisma.Decimal(dto.subtotal);
      const vatAmount = new Prisma.Decimal(dto.vatAmount);
      const total = subtotal.plus(vatAmount);
      try {
        const stored = await this.accounting.store({
          companyId: user.companyId,
          billingCycleId: cycleId,
          file: file.buffer,
        });
        reserved = stored.storageKey;
      } catch (error) {
        this.logger.error(
          `[tax-invoices:attach] storage write failed cycle=${cycleId}: ${describeStorageError(error)}`,
        );
        throw new InternalServerErrorException(MSG_NOT_SAVED);
      }
      const storageKey = reserved;
      const created = await this.write(async (tx) => {
        await this.deals.lockForQuotation(tx, user, probe.dealId, BILLING);
        const cycle = await tx.billingCycle.findFirst({
          where: {
            id: cycleId,
            companyId: user.companyId,
            engagement: { dealId: probe.dealId },
          },
          select: { currency: true },
        });
        if (cycle === null) throw new NotFoundException(MSG_CYCLE_NOT_FOUND);
        const used = await tx.taxInvoice.findFirst({
          where: {
            companyId: user.companyId,
            voidedAt: null,
            invoiceNumber: { equals: number, mode: 'insensitive' },
          },
          select: { id: true },
        });
        if (used !== null) throw this.numberUsed(number);
        const row = await tx.taxInvoice.create({
          data: {
            companyId: user.companyId,
            billingCycleId: cycleId,
            invoiceNumber: number,
            issueDate: toDate(dto.issueDate),
            currency: cycle.currency,
            subtotal,
            vatAmount,
            total,
            source: this.accounting.source,
            storageKey,
            fileName: cleanFileName(file.originalname, 'pdf'),
            mimeType: 'application/pdf',
            size: file.buffer.length,
            uploadedById: user.id,
          },
          select: { id: true },
        });
        invoiceId.value = row.id;
        if (!(await this.cleanup.settleWithin(tx, storageKey))) {
          // The job took it during a very slow upload: the content may be gone.
          throw new InternalServerErrorException(MSG_NOT_SAVED);
        }
        const places = currencyDecimals(cycle.currency) ?? 2;
        await this.audit.record(tx, user, [
          {
            action: 'taxinvoice.created',
            entityId: row.id,
            after: {
              billingCycleId: cycleId,
              invoiceNumber: number,
              issueDate: dto.issueDate,
              currency: cycle.currency,
              subtotal: subtotal.toFixed(places),
              vatAmount: vatAmount.toFixed(places),
              total: total.toFixed(places),
            },
          },
        ]);
        return row.id;
      });
      this.logger.log(
        `[tax-invoices:attach] actor=${user.id} cycle=${cycleId} invoice=${created}`,
      );
      return await this.cycles.detail(user, cycleId);
    } catch (error) {
      if (reserved !== null) {
        const survived = await settleFailedUpload(
          this.cleanup,
          reserved,
          async () =>
            invoiceId.value === null
              ? null
              : (await this.prisma.taxInvoice.findFirst({
                    where: { id: invoiceId.value },
                    select: { id: true },
                  })) === null
                ? null
                : true,
          (settleError) => {
            this.logger.error(
              `[tax-invoices:attach] could not settle the upload: ${describeSafeError(settleError)}`,
            );
          },
        );
        if (survived === true) return await this.cycles.detail(user, cycleId);
      }
      if (
        hasCode(error, 'P2002') &&
        p2002Targets(error).join(',').includes('one_number')
      ) {
        throw this.numberUsed(number);
      }
      throw this.fail('attach', error, MSG_SAVE_FAILED);
    }
  }

  // --- invoiced (plan 26 A2) ----------------------------------------------------

  /**
   * The one definition of "a live tax invoice in the reader's reach" (plan 26
   * B.5.2): the company, not voided, its period in `BillingCyclesService.scopeWhere`
   * (the deal owner's DEALS and BILLING scope, plus a report's narrowing), then
   * the issue day range, currencies, deal owners and companies ANDed on top.
   * The list, the summary, the dashboard chart and the reports all use it, so
   * they cannot disagree.
   */
  private liveInvoicedWhere(
    user: AuthUser,
    filters: {
      issuedFrom?: string | undefined;
      issuedTo?: string | undefined;
      currencies?: string[] | undefined;
      ownerIds?: string[] | undefined;
      accountIds?: string[] | undefined;
    },
    narrowing?: ReportNarrowing,
  ): Prisma.TaxInvoiceWhereInput {
    const cycle: Prisma.BillingCycleWhereInput[] = [
      this.cycles.scopeWhere(user, narrowing),
    ];
    if (filters.ownerIds !== undefined && filters.ownerIds.length > 0) {
      cycle.push({
        engagement: {
          is: { deal: { is: { ownerId: { in: filters.ownerIds } } } },
        },
      });
    }
    if (filters.accountIds !== undefined && filters.accountIds.length > 0) {
      cycle.push({
        engagement: { is: { accountId: { in: filters.accountIds } } },
      });
    }
    const and: Prisma.TaxInvoiceWhereInput[] = [
      {
        companyId: user.companyId,
        voidedAt: null,
        billingCycle: { is: { AND: cycle } },
      },
    ];
    if (filters.issuedFrom !== undefined || filters.issuedTo !== undefined) {
      and.push({
        issueDate: {
          ...(filters.issuedFrom === undefined
            ? {}
            : { gte: toDate(filters.issuedFrom) }),
          ...(filters.issuedTo === undefined
            ? {}
            : { lte: toDate(filters.issuedTo) }),
        },
      });
    }
    if (filters.currencies !== undefined && filters.currencies.length > 0) {
      and.push({ currency: { in: filters.currencies } });
    }
    return { AND: and };
  }

  /** Billing and Deals View, as every read of billing money. */
  private canReadMoney(user: AuthUser): boolean {
    return (
      hasPermission(user, BILLING, 'view') && hasPermission(user, DEALS, 'view')
    );
  }

  /**
   * Live tax invoices by issue day and currency, for the dashboard's money
   * chart and the Money report. Same scope as the billing list. Net and VAT
   * stay `Decimal`; the caller rolls the days up by the stored DATE string.
   */
  async invoicedByDay(
    user: AuthUser,
    range: { from: string; to: string },
    narrowing?: ReportNarrowing,
  ): Promise<DayInvoiced[]> {
    try {
      if (!this.canReadMoney(user)) return [];
      const groups = await this.prisma.taxInvoice.groupBy({
        by: ['issueDate', 'currency'],
        where: this.liveInvoicedWhere(
          user,
          { issuedFrom: range.from, issuedTo: range.to },
          narrowing,
        ),
        _sum: { subtotal: true, vatAmount: true },
        _count: { _all: true },
      });
      return groups.map((group) => ({
        day: dateOnly(group.issueDate),
        currency: group.currency,
        net: group._sum.subtotal ?? new Prisma.Decimal(0),
        vat: group._sum.vatAmount ?? new Prisma.Decimal(0),
        invoices: group._count._all,
      }));
    } catch (error) {
      throw this.fail('invoicedByDay', error, MSG_LOAD_FAILED);
    }
  }

  /** `GET /tax-invoices`: the invoices behind the invoiced figures. Empty without Deals View. */
  async list(
    user: AuthUser,
    query: ListTaxInvoicesDto,
  ): Promise<Paginated<TaxInvoiceListRow>> {
    try {
      const empty = {
        items: [],
        total: 0,
        page: query.page,
        limit: query.limit,
      };
      const where = this.listWhere(user, query);
      const total = await this.prisma.taxInvoice.count({ where });
      const skip = (query.page - 1) * query.limit;
      if (skip >= total) return { ...empty, total };
      const rows = await this.prisma.taxInvoice.findMany({
        where,
        orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.limit,
        select: TAX_INVOICE_LIST_SELECT,
      });
      return {
        items: rows.map((row) => this.toTaxInvoiceListRow(row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LIST_FAILED);
    }
  }

  // --- export (plan 27, B2) ---------------------------------------------------

  /** The list's rows; a reader without Billing and Deals View sees (and exports) nothing. */
  private listWhere(
    user: AuthUser,
    query: ListTaxInvoicesDto | ExportTaxInvoicesDto,
  ): Prisma.TaxInvoiceWhereInput {
    return this.canReadMoney(user)
      ? this.liveInvoicedWhere(user, query)
      : { id: { in: [] } };
  }

  async exportCount(
    user: AuthUser,
    query: ExportTaxInvoicesDto,
  ): Promise<ExportCount> {
    assertCanExport(user, BILLING);
    const where = this.listWhere(user, query);
    return countExport(
      { logger: this.logger },
      user,
      TAX_INVOICE_EXPORT_SPEC,
      () => this.prisma.taxInvoice.count({ where }),
    );
  }

  async exportFile(
    user: AuthUser,
    query: ExportTaxInvoicesDto,
  ): Promise<ExportFile> {
    assertCanExport(user, BILLING);
    const where = this.listWhere(user, query);
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: TAX_INVOICE_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.taxInvoice.count({ where }),
          page: async (db, skip, take) => {
            const rows = await db.taxInvoice.findMany({
              where,
              orderBy: [
                { issueDate: 'desc' },
                { createdAt: 'desc' },
                { id: 'asc' },
              ],
              skip,
              take,
              select: TAX_INVOICE_LIST_SELECT,
            });
            return rows.map((row) => this.toTaxInvoiceListRow(row));
          },
        },
        describeFilters: () =>
          describeTaxInvoiceFilters(query, this.names.lookups(user)),
        search: null,
        sortedBy: 'Issue date, newest first',
      },
    );
  }

  private toTaxInvoiceListRow(
    row: Prisma.TaxInvoiceGetPayload<{
      select: typeof TAX_INVOICE_LIST_SELECT;
    }>,
  ): TaxInvoiceListRow {
    const { deal, account } = row.billingCycle.engagement;
    return {
      id: row.id,
      invoiceNumber: row.invoiceNumber,
      issueDate: dateOnly(row.issueDate),
      currency: row.currency,
      subtotal: fixed(row.subtotal, row.currency),
      vatAmount: fixed(row.vatAmount, row.currency),
      total: fixed(row.total, row.currency),
      client: { id: account.id, name: account.name },
      deal: {
        id: deal.id,
        title: deal.title,
        owner: {
          id: deal.owner.id,
          name: deal.owner.name,
          active: deal.owner.isActive,
        },
      },
      billingCycleId: row.billingCycleId,
    };
  }

  /** `GET /tax-invoices/summary`: net, VAT and total per currency over the same filters. */
  async summary(
    user: AuthUser,
    filters: TaxInvoiceFiltersDto,
  ): Promise<TaxInvoiceSummaryLine[]> {
    try {
      if (!this.canReadMoney(user)) return [];
      const groups = await this.prisma.taxInvoice.groupBy({
        by: ['currency'],
        where: this.liveInvoicedWhere(user, filters),
        _sum: { subtotal: true, vatAmount: true, total: true },
        _count: { _all: true },
      });
      return groups
        .map((group) => ({
          currency: group.currency,
          net: fixed(
            group._sum.subtotal ?? new Prisma.Decimal(0),
            group.currency,
          ),
          vat: fixed(
            group._sum.vatAmount ?? new Prisma.Decimal(0),
            group.currency,
          ),
          total: fixed(
            group._sum.total ?? new Prisma.Decimal(0),
            group.currency,
          ),
          invoices: group._count._all,
        }))
        .sort((a, b) => a.currency.localeCompare(b.currency));
    } catch (error) {
      throw this.fail('summary', error, MSG_LIST_FAILED);
    }
  }

  // --- download -----------------------------------------------------------------

  async file(
    user: AuthUser,
    id: string,
    inline: boolean,
  ): Promise<PaymentProofDownload> {
    const held: { opened: OpenedFile | null } = { opened: null };
    try {
      const row = await this.readable(user, id);
      try {
        held.opened = await this.storage.open(row.storageKey);
      } catch (error) {
        if (error instanceof StorageFileMissingError) {
          this.logger.error(
            `[tax-invoices:file] row without file invoice=${id}`,
          );
          throw new NotFoundException(MSG_GONE);
        }
        throw error;
      }
      await this.audit.record(this.prisma, user, [
        { action: 'taxinvoice.opened', entityId: id },
      ]);
      return {
        stream: held.opened.stream,
        contentType: 'application/pdf',
        size: held.opened.size,
        disposition: contentDisposition(row.fileName, inline),
      };
    } catch (error) {
      held.opened?.stream.destroy();
      throw this.fail('file', error, MSG_LOAD_FAILED);
    }
  }

  // --- send ---------------------------------------------------------------------

  async sendOptions(
    user: AuthUser,
    id: string,
  ): Promise<TaxInvoiceSendOptions> {
    try {
      const row = await this.readable(user, id);
      const [options, profile] = await Promise.all([
        this.contacts.emailOptions(user, row.accountId),
        this.settings.companyProfile(user.companyId),
      ]);
      const defaults = options.filter((option) => option.isBillingContact);
      const values = {
        number: row.invoiceNumber,
        company: profile.legalName,
        name: defaults[0]?.name ?? '',
        sender: user.name,
      };
      return {
        contacts: options.map((option) => ({
          id: option.id,
          name: option.name,
          email: option.email,
          isBillingContact: option.isBillingContact,
        })),
        defaultContactIds: defaults.map((option) => option.id),
        subject: fillTaxInvoicePlaceholders(
          TAX_INVOICE_DEFAULT_SUBJECT,
          values,
        ),
        message: fillTaxInvoicePlaceholders(
          TAX_INVOICE_DEFAULT_MESSAGE,
          values,
        ),
        mailConfigured: this.mail.isConfigured(),
      };
    } catch (error) {
      throw this.fail('sendOptions', error, MSG_LOAD_FAILED);
    }
  }

  async send(
    user: AuthUser,
    id: string,
    dto: SendTaxInvoiceDto,
  ): Promise<BillingCycleDetail> {
    try {
      if (!this.mail.isConfigured()) throw new ConflictException(MSG_NO_MAIL);
      const row = await this.readable(user, id);
      if (row.voidedAt !== null) throw new ConflictException(MSG_REMOVED);
      const options = await this.contacts.emailOptions(user, row.accountId);
      const chosen = dto.contactIds.map((contactId) =>
        options.find((option) => option.id === contactId),
      );
      const found = chosen.flatMap((option) => (option ? [option] : []));
      if (found.length !== chosen.length) {
        throw fieldError('contactIds', MSG_RECIPIENT);
      }
      const profile = await this.settings.companyProfile(user.companyId);
      const values = {
        number: row.invoiceNumber,
        company: profile.legalName,
        name: found[0]?.name ?? '',
        sender: user.name,
      };
      const subject = fillTaxInvoicePlaceholders(
        dto.subject ?? TAX_INVOICE_DEFAULT_SUBJECT,
        values,
      );
      const message = fillTaxInvoicePlaceholders(
        dto.message ?? TAX_INVOICE_DEFAULT_MESSAGE,
        values,
      );
      // The file and the email happen outside any transaction.
      let content: Buffer;
      try {
        const opened = await this.storage.open(row.storageKey);
        content = await readAll(opened);
      } catch (error) {
        if (error instanceof StorageFileMissingError) {
          throw new NotFoundException(MSG_GONE);
        }
        throw error;
      }
      const signature = await this.users.signatureOf(user.companyId, user.id);
      const email = taxInvoiceEmail(subject, message, signature);
      try {
        await this.mail.send({
          to: found.map((option) => option.email).join(', '),
          subject: email.subject,
          text: email.text,
          html: email.html,
          attachments: [
            {
              filename: row.fileName,
              content,
              contentType: 'application/pdf',
            },
          ],
          replyTo: user.email,
        });
      } catch (error) {
        this.logger.error(
          `[tax-invoices:send] mail failed invoice=${id}: ${describeMailError(error)}`,
        );
        throw new BadGatewayException(MSG_MAIL_FAILED);
      }
      await this.write(async (tx) => {
        const deal = await this.deals.lockForQuotation(
          tx,
          user,
          row.dealId,
          BILLING,
        );
        await tx.$queryRaw`
          SELECT "id" FROM "TaxInvoice" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const now = new Date();
        await tx.taxInvoice.updateMany({
          where: { id, companyId: user.companyId },
          data: { sentAt: now, sentById: user.id },
        });
        const may =
          hasPermission(user, PermissionModule.ACTIVITIES, 'create') &&
          hasPermission(user, DEALS, 'edit') &&
          isInScope(user, DEALS, deal.ownerId) &&
          !deal.archived;
        if (may) {
          await this.activities.addWithin(
            tx,
            user,
            { entity: 'DEALS', id: row.dealId },
            {
              type: 'EMAIL',
              subject: `Tax invoice ${row.invoiceNumber} sent`,
              body: `Sent to ${found.map((option) => option.name).join(', ')}`,
              date: companyDay(now, user.company.timezone),
              time: companyClock(now, user.company.timezone),
            },
          );
        }
        await this.audit.record(tx, user, [
          {
            action: 'taxinvoice.sent',
            entityId: id,
            after: { contactIds: found.map((option) => option.id) },
          },
        ]);
      });
      this.logger.log(`[tax-invoices:send] actor=${user.id} invoice=${id}`);
      return await this.cycles.detail(user, row.billingCycleId);
    } catch (error) {
      throw this.fail('send', error, MSG_SAVE_FAILED);
    }
  }

  // --- void ---------------------------------------------------------------------

  async void(
    user: AuthUser,
    id: string,
    dto: VoidDto,
  ): Promise<BillingCycleDetail> {
    try {
      const row = await this.readable(user, id);
      await this.write(async (tx) => {
        await this.deals.lockForQuotation(tx, user, row.dealId, BILLING);
        await tx.$queryRaw`
          SELECT "id" FROM "TaxInvoice" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const written = await tx.taxInvoice.updateMany({
          where: { id, companyId: user.companyId, voidedAt: null },
          data: {
            voidedAt: new Date(),
            voidedById: user.id,
            voidReason: dto.reason,
          },
        });
        if (written.count !== 1) throw new ConflictException(MSG_REMOVED);
        await this.audit.record(tx, user, [
          {
            action: 'taxinvoice.voided',
            entityId: id,
            after: { reason: dto.reason },
          },
        ]);
      });
      this.logger.log(`[tax-invoices:void] actor=${user.id} invoice=${id}`);
      return await this.cycles.detail(user, row.billingCycleId);
    } catch (error) {
      throw this.fail('void', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers ------------------------------------------------------------------

  /** The invoice in the reader's scope (company, then the deal's owner), or 404. */
  private async readable(
    user: AuthUser,
    id: string,
  ): Promise<{
    invoiceNumber: string;
    storageKey: string;
    fileName: string;
    voidedAt: Date | null;
    billingCycleId: string;
    dealId: string;
    accountId: string;
  }> {
    if (!hasPermission(user, DEALS, 'view')) {
      throw new NotFoundException(MSG_NOT_FOUND);
    }
    const row = await this.prisma.taxInvoice.findFirst({
      where: {
        id,
        companyId: user.companyId,
        billingCycle: { is: this.cycles.scopeWhere(user) },
      },
      select: {
        invoiceNumber: true,
        storageKey: true,
        fileName: true,
        voidedAt: true,
        billingCycleId: true,
        billingCycle: {
          select: {
            engagement: { select: { dealId: true, accountId: true } },
          },
        },
      },
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    return {
      invoiceNumber: row.invoiceNumber,
      storageKey: row.storageKey,
      fileName: row.fileName,
      voidedAt: row.voidedAt,
      billingCycleId: row.billingCycleId,
      dealId: row.billingCycle.engagement.dealId,
      accountId: row.billingCycle.engagement.accountId,
    };
  }

  private async probeCycle(
    user: AuthUser,
    cycleId: string,
  ): Promise<{ dealId: string; currency: string }> {
    if (!hasPermission(user, DEALS, 'view')) {
      throw new NotFoundException(MSG_CYCLE_NOT_FOUND);
    }
    const row = await this.prisma.billingCycle.findFirst({
      where: { id: cycleId, ...this.cycles.scopeWhere(user) },
      select: { currency: true, engagement: { select: { dealId: true } } },
    });
    if (row === null) throw new NotFoundException(MSG_CYCLE_NOT_FOUND);
    return { dealId: row.engagement.dealId, currency: row.currency };
  }

  private numberUsed(number: string): ConflictException {
    return new ConflictException({
      message: msgNumberUsed(number),
      fieldErrors: { invoiceNumber: [msgNumberUsed(number)] },
    });
  }

  /** One transaction; once more after a deadlock, then the caller maps it to 409. */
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
      this.logger.warn(
        `[tax-invoices:${method}] unique conflict on ${targets}`,
      );
      return new ConflictException(MSG_BUSY);
    }
    if (hasCode(error, 'P2003') || isDeadlock(error)) {
      this.logger.warn(`[tax-invoices:${method}] ${describeError(error)}`);
      return new ConflictException(MSG_BUSY);
    }
    this.logger.error(`[tax-invoices:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
