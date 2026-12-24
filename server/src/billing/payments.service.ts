import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope, ownerScope } from '../common/authorization/owner-scope';
import {
  narrowingClauses,
  type ReportNarrowing,
} from '../common/authorization/report-narrowing';
import { companyDay } from '../common/company-time';
import {
  BILLING_FILE_MAX_BYTES,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { hasCode, isDeadlock } from '../common/db-helpers';
import {
  describeError,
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
import type { Paginated } from '../common/types/paginated';
import { DealsService } from '../deals/deals.service';
import { money } from '../document-html/format';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import {
  describePaymentFilters,
  PAYMENT_EXPORT_SPEC,
} from './billing-export.columns';
import { BillingExportNames } from './billing-export-names.service';
import type { ExportPaymentsDto } from './dto/export-billing.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ProformasService } from '../proformas/proformas.service';
import { dateOnly, toDate } from '../sales-documents/dates';
import { currencyDecimals } from '../settings/currencies';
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
  MoneyCount,
  PaymentListRow,
  PaymentProofDownload,
  WaitingPayment,
} from './billing.types';
import { CycleGeneratorService } from './cycle-generator.service';
import { fitProblem, outstandingOf } from './cycle-rules';
import type { AttachPaymentDto } from './dto/attach-payment.dto';
import type { ListWaitingPaymentsDto } from './dto/list-billing-cycles.dto';
import type {
  ListPaymentsDto,
  PaymentFiltersDto,
} from './dto/list-payments.dto';
import { fixed } from './engagement-views';
import type { DayMoney } from './money-received';
import type { DealFacts, DealMoney } from './money-ranking';
import type { RecordPaymentDto } from './dto/record-payment.dto';
import type { VoidDto } from './dto/void.dto';
import { PaymentLedgerService } from './payment-ledger.service';

const BILLING = PermissionModule.BILLING;
const DEALS = PermissionModule.DEALS;
const MIN_DAY = '2000-01-01';

const MSG_CYCLE_NOT_FOUND = 'Billing period not found';
const MSG_NOT_FOUND = 'Payment not found';
const MSG_FUTURE = "The day can't be in the future";
const MSG_OLD = 'Enter a day from the year 2000';
const MSG_ZERO = 'Enter an amount above zero';
const MSG_SETTLED = 'This period is already paid';
const MSG_DEAL_ARCHIVED = 'This deal is archived';
const MSG_CARD_CONFIRMING =
  'A card payment for this period is being confirmed. Try again in a minute';
const MSG_STRIPE_OPEN =
  'The client has the payment page open and it could not be closed. Try again in a minute';
const MSG_CARD_VOID =
  'A card payment cannot be removed here. Refund it in Stripe';
const MSG_VOIDED = 'This payment was already removed';
const MSG_CANNOT_ATTACH = 'This payment cannot go on that period';
const MSG_PROOF_TYPE = 'Choose a PDF, JPEG or PNG';
const MSG_EMPTY_FILE = 'The file is empty';
const MSG_TOO_BIG = 'The file is larger than 10 MB';
const MSG_NO_PROOF = 'This payment has no proof file';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_GONE = 'The file could not be found';
const MSG_LOAD_FAILED = 'Failed to load payments';
const MSG_PAYMENTS_FAILED = 'The payments could not be loaded';
const MSG_SAVE_FAILED = 'Failed to save the payment';
const MSG_NOT_SAVED = 'The file could not be saved';

const PROOF_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

/** What the upload interceptor hands over (memory storage). */
export type UploadedBytes = { originalname: string; buffer: Buffer };

/**
 * Money on periods, from the staff's side (plan 22, 4.1 and 5.3): record a
 * payment, remove one, put a waiting one on a period, open a proof file. All
 * the writing of amounts and statuses is in `PaymentLedgerService`. Lock order:
 * the deal, then what the ledger takes (company, engagement, period, payment
 * rows). No storage, mail or Stripe call inside a transaction.
 *
 * Deviation: the proof file travels with `POST /billing-cycles/:id/payments`
 * (the payment table's guard trigger lets no proof column change after the row
 * is inserted), so there is no separate `POST /payments/:id/proof`.
 */
/** What a payments list row reads (plan 26 A2.4.3). */
const PAYMENT_LIST_SELECT = {
  id: true,
  paidOn: true,
  amount: true,
  currency: true,
  method: true,
  source: true,
  billingCycleId: true,
  proforma: { select: { id: true, number: true } },
  deal: {
    select: {
      id: true,
      title: true,
      ownerId: true,
      owner: { select: { id: true, name: true } },
      account: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.PaymentSelect;

@Injectable()
export class PaymentsService implements OnModuleInit {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    private readonly ledger: PaymentLedgerService,
    private readonly cycles: BillingCyclesService,
    private readonly generator: CycleGeneratorService,
    private readonly proformas: ProformasService,
    private readonly online: OnlinePaymentsService,
    private readonly cleanup: FileCleanupService,
    private readonly stored: StoredContentRegistry,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly names: BillingExportNames,
  ) {}

  onModuleInit(): void {
    // Without this the clean-up job would delete proof files.
    this.stored.register({
      key: 'payments',
      isUsed: async (storageKey) =>
        (await this.prisma.payment.findFirst({
          where: { proofStorageKey: storageKey },
          select: { id: true },
        })) !== null,
    });
  }

  // --- record -------------------------------------------------------------------

  async record(
    user: AuthUser,
    cycleId: string,
    dto: RecordPaymentDto,
    file: UploadedBytes | undefined,
  ): Promise<BillingCycleDetail> {
    const amount = new Prisma.Decimal(dto.amount);
    if (amount.lte(0)) throw fieldError('amount', MSG_ZERO);
    const today = companyDay(new Date(), user.company.timezone);
    if (dto.paidOn > today) throw fieldError('paidOn', MSG_FUTURE);
    if (dto.paidOn < MIN_DAY) throw fieldError('paidOn', MSG_OLD);
    const paymentId = randomUUID();
    let reserved: string | null = null;
    try {
      const probe = await this.probeCycle(user, cycleId);
      assertAmountFits(dto.amount, probe.currency);
      const proof = file === undefined ? null : this.checkProof(file);
      // An open Stripe page of the period's proforma ends first, outside any transaction.
      await this.closeCheckouts(user.companyId, cycleId, probe.dealId);
      if (proof !== null && file !== undefined) {
        const key = `payments/${user.companyId}/${paymentId}/${randomUUID()}.${proof.ext}`;
        await this.cleanup.expect(key);
        reserved = key;
        try {
          await this.storage.save(key, file.buffer, proof.contentType);
        } catch (error) {
          this.logger.error(
            `[payments:record] storage write failed cycle=${cycleId}: ${describeStorageError(error)}`,
          );
          throw new InternalServerErrorException(MSG_NOT_SAVED);
        }
      }
      const result = await this.write((tx) =>
        this.recordWithin(tx, user, {
          cycleId,
          dealId: probe.dealId,
          paymentId,
          amount,
          dto,
          proof:
            proof === null || file === undefined || reserved === null
              ? null
              : {
                  key: reserved,
                  fileName: cleanFileName(file.originalname, proof.ext),
                  contentType: proof.contentType,
                  size: file.buffer.length,
                },
        }),
      );
      this.logger.log(
        `[payments:record] actor=${user.id} cycle=${cycleId} payment=${paymentId}`,
      );
      if (result.activated) this.generator.afterActivated(result.engagementId);
      return await this.cycles.detail(user, cycleId);
    } catch (error) {
      if (reserved !== null) {
        const survivor = await this.settleFailedProof(paymentId, reserved);
        if (survivor) {
          return await this.cycles.detail(user, cycleId);
        }
      }
      throw this.fail('record', error, MSG_SAVE_FAILED);
    }
  }

  private async recordWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    input: {
      cycleId: string;
      dealId: string;
      paymentId: string;
      amount: Prisma.Decimal;
      dto: RecordPaymentDto;
      proof: {
        key: string;
        fileName: string;
        contentType: string;
        size: number;
      } | null;
    },
  ): Promise<{ activated: boolean; engagementId: string }> {
    const companyId = user.companyId;
    const deal = await this.deals.lockForQuotation(
      tx,
      user,
      input.dealId,
      BILLING,
    );
    if (deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
    const live = await tx.proformaInvoice.findFirst({
      where: {
        companyId,
        billingCycleId: input.cycleId,
        status: { in: ['DRAFT', 'SENT'] },
      },
      select: { id: true, purpose: true, status: true },
    });
    // A draft is never linked: a payment can't be removed, so it would block deleting the draft.
    const linkId = live?.status === 'SENT' ? live.id : null;
    if (live !== null) {
      const facts = await this.online.groupFacts(
        tx,
        companyId,
        { kind: 'PROFORMA', id: live.id },
        {
          dealId: input.dealId,
          firstPayment: live.purpose === 'FIRST_PAYMENT',
        },
      );
      if (facts.paid || facts.processing) {
        throw new ConflictException(MSG_CARD_CONFIRMING);
      }
      if (facts.open) throw new ConflictException(MSG_STRIPE_OPEN);
    }
    const chain = await this.ledger.lockChain(
      tx,
      companyId,
      input.dealId,
      input.cycleId,
    );
    if (chain === null) throw new NotFoundException(MSG_CYCLE_NOT_FOUND);
    const { cycle } = chain;
    if (cycle.status === 'PAID' || cycle.status === 'WAIVED') {
      throw new ConflictException(MSG_SETTLED);
    }
    const left = outstandingOf(cycle.amount, cycle.paidAmount);
    if (
      fitProblem(cycle, { currency: cycle.currency, amount: input.amount }) !==
      null
    ) {
      const places = currencyDecimals(cycle.currency) ?? 2;
      throw fieldError(
        'amount',
        `This is more than the ${money(left.toFixed(places), cycle.currency)} still to pay`,
      );
    }
    const reference = input.dto.reference ?? null;
    const note = input.dto.note ?? null;
    const created = await tx.payment.create({
      data: {
        id: input.paymentId,
        companyId,
        dealId: input.dealId,
        billingCycleId: input.cycleId,
        source: 'MANUAL',
        amount: input.amount,
        currency: cycle.currency,
        paidOn: toDate(input.dto.paidOn),
        method: input.dto.method,
        reference,
        note,
        proformaId: linkId,
        recordedById: user.id,
        ...(input.proof === null
          ? {}
          : {
              proofStorageKey: input.proof.key,
              proofFileName: input.proof.fileName,
              proofMimeType: input.proof.contentType,
              proofSize: input.proof.size,
            }),
      },
      select: { id: true },
    });
    if (
      input.proof !== null &&
      !(await this.cleanup.settleWithin(tx, input.proof.key))
    ) {
      // The job took it during a very slow upload: the content may be gone.
      throw new InternalServerErrorException(MSG_NOT_SAVED);
    }
    await this.audit.record(tx, user, [
      {
        action: 'payment.recorded',
        entityId: created.id,
        after: {
          billingCycleId: input.cycleId,
          dealId: input.dealId,
          source: 'MANUAL',
          amount: input.amount.toFixed(currencyDecimals(cycle.currency) ?? 2),
          currency: cycle.currency,
          paidOn: input.dto.paidOn,
          method: input.dto.method,
          reference,
          proformaId: linkId,
          onlinePaymentId: null,
          testMode: false,
        },
      },
    ]);
    const activated = await this.ledger.applyWithin(
      tx,
      { companyId, id: user.id },
      chain,
      created.id,
    );
    return { activated, engagementId: chain.engagement.id };
  }

  // --- void ---------------------------------------------------------------------

  async void(
    user: AuthUser,
    paymentId: string,
    dto: VoidDto,
  ): Promise<BillingCycleDetail | { waiting: true }> {
    try {
      const probe = await this.probePayment(user, paymentId);
      if (probe.source === 'ONLINE') throw new ConflictException(MSG_CARD_VOID);
      if (probe.voidedAt !== null) throw new ConflictException(MSG_VOIDED);
      await this.write(async (tx) => {
        await this.deals.lockForQuotation(tx, user, probe.dealId, BILLING);
        if (probe.source === 'PROFORMA_MARK' && probe.proformaId !== null) {
          // Taking the mark back voids this payment in the same transaction.
          await this.proformas.clearPaidWithin(
            tx,
            user,
            probe.proformaId,
            dto.reason,
          );
          return;
        }
        const chain =
          probe.billingCycleId === null
            ? null
            : await this.ledger.lockChain(
                tx,
                user.companyId,
                probe.dealId,
                probe.billingCycleId,
              );
        if (chain === null && probe.billingCycleId !== null) {
          throw new NotFoundException(MSG_NOT_FOUND);
        }
        if (chain === null) {
          await tx.$queryRaw`
            SELECT "id" FROM "Payment" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
        }
        const done = await this.ledger.voidRow(
          tx,
          { companyId: user.companyId, id: user.id },
          paymentId,
          dto.reason,
        );
        if (!done) throw new ConflictException(MSG_VOIDED);
        if (chain !== null) {
          await this.ledger.applyWithin(
            tx,
            { companyId: user.companyId, id: user.id },
            await this.ledger.freshChain(tx, user.companyId, chain),
            paymentId,
          );
        }
      });
      this.logger.log(`[payments:void] actor=${user.id} payment=${paymentId}`);
      return probe.billingCycleId === null
        ? { waiting: true }
        : await this.cycles.detail(user, probe.billingCycleId);
    } catch (error) {
      throw this.fail('void', error, MSG_SAVE_FAILED);
    }
  }

  // --- waiting payments ---------------------------------------------------------

  async waiting(
    user: AuthUser,
    query: ListWaitingPaymentsDto,
  ): Promise<Paginated<WaitingPayment>> {
    try {
      const empty = {
        items: [],
        total: 0,
        page: query.page,
        limit: query.limit,
      };
      if (!hasPermission(user, DEALS, 'view')) return empty;
      const where = this.waitingWhere(user);
      const total = await this.prisma.payment.count({ where });
      const rows = await this.prisma.payment.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          amount: true,
          currency: true,
          paidOn: true,
          source: true,
          proforma: {
            select: {
              id: true,
              number: true,
            },
          },
          deal: {
            select: {
              id: true,
              title: true,
              account: { select: { id: true, name: true } },
            },
          },
        },
      });
      const withSetup = new Set(
        (
          await this.prisma.engagement.findMany({
            where: {
              companyId: user.companyId,
              dealId: { in: rows.map((row) => row.deal.id) },
            },
            select: { dealId: true },
          })
        ).map((engagement) => engagement.dealId),
      );
      const canSeeProformas = hasPermission(
        user,
        PermissionModule.PROFORMAS,
        'view',
      );
      return {
        items: rows.map((row) => ({
          id: row.id,
          amount: row.amount.toFixed(currencyDecimals(row.currency) ?? 2),
          currency: row.currency,
          paidOn: dateOnly(row.paidOn),
          source: row.source,
          deal: { id: row.deal.id, title: row.deal.title },
          client: { id: row.deal.account.id, name: row.deal.account.name },
          proforma:
            row.proforma === null
              ? null
              : {
                  id: canSeeProformas ? row.proforma.id : null,
                  number: row.proforma.number,
                },
          reason: withSetup.has(row.deal.id)
            ? ('DOES_NOT_FIT' as const)
            : ('NOT_SET_UP' as const),
        })),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('waiting', error, MSG_LOAD_FAILED);
    }
  }

  /** Live payments that wait for a period; the one definition the list and the dashboard count share. */
  private waitingWhere(user: AuthUser): Prisma.PaymentWhereInput {
    return {
      ...this.scopeWhere(user),
      billingCycleId: null,
      voidedAt: null,
    };
  }

  /** How many payments wait for a period, in the reader's scope (the waiting list's total). */
  async waitingCount(user: AuthUser): Promise<number> {
    try {
      if (!this.canReadMoney(user)) return 0;
      return await this.prisma.payment.count({
        where: this.waitingWhere(user),
      });
    } catch (error) {
      throw this.fail('waitingCount', error, MSG_LOAD_FAILED);
    }
  }

  // --- money received (plan 26 A2) ----------------------------------------------

  /** Billing and Deals View, as every read of billing money. */
  private canReadMoney(user: AuthUser): boolean {
    return (
      hasPermission(user, BILLING, 'view') && hasPermission(user, DEALS, 'view')
    );
  }

  /**
   * The one definition of money received: live, not a test payment, in the
   * reader's scope, paid on or before company today. The list, the summary, the
   * dashboard card and the chart all use this, so they cannot disagree.
   * `ownerIds` and `currencies` are ANDed on top and can only narrow.
   */
  private receivedWhere(
    user: AuthUser,
    filters: {
      paidFrom?: string | undefined;
      paidTo?: string | undefined;
      currencies?: string[] | undefined;
      ownerIds?: string[] | undefined;
      accountIds?: string[] | undefined;
    },
    today: string,
    testMode: boolean,
    narrowing?: ReportNarrowing,
  ): Prisma.PaymentWhereInput {
    const and: Prisma.PaymentWhereInput[] = [
      this.scopeWhere(user, narrowing),
      { voidedAt: null, testMode },
      {
        paidOn: {
          ...(filters.paidFrom === undefined
            ? {}
            : { gte: toDate(filters.paidFrom) }),
          lte: toDate(
            filters.paidTo !== undefined && filters.paidTo < today
              ? filters.paidTo
              : today,
          ),
        },
      },
    ];
    if (filters.currencies !== undefined && filters.currencies.length > 0) {
      and.push({ currency: { in: filters.currencies } });
    }
    if (filters.ownerIds !== undefined && filters.ownerIds.length > 0) {
      and.push({ deal: { is: { ownerId: { in: filters.ownerIds } } } });
    }
    if (filters.accountIds !== undefined && filters.accountIds.length > 0) {
      and.push({ deal: { is: { accountId: { in: filters.accountIds } } } });
    }
    return { AND: and };
  }

  /** Money received per currency (`GET /payments/summary`). */
  async receivedSummary(
    user: AuthUser,
    filters: PaymentFiltersDto,
  ): Promise<MoneyCount[]> {
    try {
      if (!this.canReadMoney(user)) return [];
      const today = companyDay(new Date(), user.company.timezone);
      const groups = await this.prisma.payment.groupBy({
        by: ['currency'],
        where: this.receivedWhere(user, filters, today, false),
        _sum: { amount: true },
        _count: { _all: true },
      });
      return groups
        .map((group) => ({
          currency: group.currency,
          amount: fixed(
            group._sum.amount ?? new Prisma.Decimal(0),
            group.currency,
          ),
          payments: group._count._all,
        }))
        .sort((a, b) => a.currency.localeCompare(b.currency));
    } catch (error) {
      throw this.fail('summary', error, MSG_PAYMENTS_FAILED);
    }
  }

  /** The same money by day and currency; callers roll it up by the stored date string. */
  async receivedByDay(
    user: AuthUser,
    range: { from: string; to: string },
    narrowing?: ReportNarrowing,
  ): Promise<DayMoney[]> {
    try {
      if (!this.canReadMoney(user)) return [];
      const today = companyDay(new Date(), user.company.timezone);
      const groups = await this.prisma.payment.groupBy({
        by: ['paidOn', 'currency'],
        where: this.receivedWhere(
          user,
          { paidFrom: range.from, paidTo: range.to },
          today,
          false,
          narrowing,
        ),
        _sum: { amount: true },
        _count: { _all: true },
      });
      return groups.map((group) => ({
        day: dateOnly(group.paidOn),
        currency: group.currency,
        amount: group._sum.amount ?? new Prisma.Decimal(0),
        payments: group._count._all,
      }));
    } catch (error) {
      throw this.fail('receivedByDay', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Money received per deal and currency in each window (plan 26 A2.11), with
   * the client and owner of every deal found. The same `receivedWhere` as the
   * list, so a ranking row equals the list's total for its company or owner,
   * paid range and currency. The caller folds deals into clients or staff.
   */
  async receivedByDeal(
    user: AuthUser,
    windows: readonly { from: string; to: string }[],
    narrowing?: ReportNarrowing,
  ): Promise<{ windows: DealMoney[][]; deals: Map<string, DealFacts> }> {
    try {
      if (!this.canReadMoney(user)) {
        return { windows: windows.map(() => []), deals: new Map() };
      }
      const today = companyDay(new Date(), user.company.timezone);
      const grouped = await Promise.all(
        windows.map((window) =>
          this.prisma.payment.groupBy({
            by: ['dealId', 'currency'],
            where: this.receivedWhere(
              user,
              { paidFrom: window.from, paidTo: window.to },
              today,
              false,
              narrowing,
            ),
            _sum: { amount: true },
            _count: { _all: true },
          }),
        ),
      );
      const dealIds = [
        ...new Set(grouped.flatMap((rows) => rows.map((row) => row.dealId))),
      ];
      const found =
        dealIds.length === 0
          ? []
          : await this.prisma.deal.findMany({
              where: { companyId: user.companyId, id: { in: dealIds } },
              select: {
                id: true,
                account: { select: { id: true, name: true } },
                owner: { select: { id: true, name: true, isActive: true } },
              },
            });
      return {
        windows: grouped.map((rows) =>
          rows.map((row) => ({
            dealId: row.dealId,
            currency: row.currency,
            amount: row._sum.amount ?? new Prisma.Decimal(0),
            payments: row._count._all,
          })),
        ),
        deals: new Map(
          found.map((deal) => [
            deal.id,
            {
              account: { id: deal.account.id, name: deal.account.name },
              owner: {
                id: deal.owner.id,
                name: deal.owner.name,
                active: deal.owner.isActive,
              },
            },
          ]),
        ),
      };
    } catch (error) {
      throw this.fail('receivedByDeal', error, MSG_LOAD_FAILED);
    }
  }

  /** Test payments the money figures leave out, in the same scope and window (a count only). */
  async testCount(
    user: AuthUser,
    range: { from: string; to: string },
    narrowing?: ReportNarrowing,
  ): Promise<number> {
    try {
      if (!this.canReadMoney(user)) return 0;
      const today = companyDay(new Date(), user.company.timezone);
      return await this.prisma.payment.count({
        where: this.receivedWhere(
          user,
          { paidFrom: range.from, paidTo: range.to },
          today,
          true,
          narrowing,
        ),
      });
    } catch (error) {
      throw this.fail('testCount', error, MSG_LOAD_FAILED);
    }
  }

  /** `GET /payments`: the payments behind the money received figures. */
  async list(
    user: AuthUser,
    query: ListPaymentsDto,
  ): Promise<Paginated<PaymentListRow>> {
    try {
      const empty = {
        items: [],
        total: 0,
        page: query.page,
        limit: query.limit,
      };
      const where = this.listWhere(user, query);
      const total = await this.prisma.payment.count({ where });
      const skip = (query.page - 1) * query.limit;
      if (skip >= total) return { ...empty, total };
      const rows = await this.prisma.payment.findMany({
        where,
        orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.limit,
        select: PAYMENT_LIST_SELECT,
      });
      const canSeeProformas = hasPermission(
        user,
        PermissionModule.PROFORMAS,
        'view',
      );
      return {
        items: rows.map((row) =>
          this.toPaymentListRow(user, row, canSeeProformas),
        ),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_PAYMENTS_FAILED);
    }
  }

  // --- export (plan 27, B2) ---------------------------------------------------

  /** The list's rows; a reader without Billing and Deals View sees (and exports) nothing. */
  private listWhere(
    user: AuthUser,
    query: ListPaymentsDto | ExportPaymentsDto,
  ): Prisma.PaymentWhereInput {
    if (!this.canReadMoney(user)) return { id: { in: [] } };
    const today = companyDay(new Date(), user.company.timezone);
    return this.receivedWhere(user, query, today, false);
  }

  async exportCount(
    user: AuthUser,
    query: ExportPaymentsDto,
  ): Promise<ExportCount> {
    assertCanExport(user, BILLING);
    const where = this.listWhere(user, query);
    return countExport({ logger: this.logger }, user, PAYMENT_EXPORT_SPEC, () =>
      this.prisma.payment.count({ where }),
    );
  }

  async exportFile(
    user: AuthUser,
    query: ExportPaymentsDto,
  ): Promise<ExportFile> {
    assertCanExport(user, BILLING);
    const where = this.listWhere(user, query);
    const canSeeProformas = hasPermission(
      user,
      PermissionModule.PROFORMAS,
      'view',
    );
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: PAYMENT_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.payment.count({ where }),
          page: async (db, skip, take) => {
            const rows = await db.payment.findMany({
              where,
              orderBy: [
                { paidOn: 'desc' },
                { createdAt: 'desc' },
                { id: 'asc' },
              ],
              skip,
              take,
              select: PAYMENT_LIST_SELECT,
            });
            return rows.map((row) =>
              this.toPaymentListRow(user, row, canSeeProformas),
            );
          },
        },
        describeFilters: () =>
          describePaymentFilters(query, this.names.lookups(user)),
        search: null,
        sortedBy: 'Paid on, newest first',
      },
    );
  }

  private toPaymentListRow(
    user: AuthUser,
    row: Prisma.PaymentGetPayload<{ select: typeof PAYMENT_LIST_SELECT }>,
    canSeeProformas: boolean,
  ): PaymentListRow {
    return {
      id: row.id,
      paidOn: dateOnly(row.paidOn),
      amount: fixed(row.amount, row.currency),
      currency: row.currency,
      method: row.method,
      source: row.source,
      client: { id: row.deal.account.id, name: row.deal.account.name },
      deal: {
        id: row.deal.id,
        title: row.deal.title,
        owner: { id: row.deal.owner.id, name: row.deal.owner.name },
      },
      billingCycleId: row.billingCycleId,
      proforma:
        row.proforma !== null &&
        canSeeProformas &&
        isInScope(user, PermissionModule.PROFORMAS, row.deal.ownerId)
          ? { id: row.proforma.id, number: row.proforma.number }
          : null,
    };
  }

  async attach(
    user: AuthUser,
    paymentId: string,
    dto: AttachPaymentDto,
  ): Promise<BillingCycleDetail> {
    try {
      const probe = await this.probePayment(user, paymentId);
      const activation: { engagementId: string | null } = {
        engagementId: null,
      };
      await this.write(async (tx) => {
        activation.engagementId = null;
        await this.deals.lockForQuotation(tx, user, probe.dealId, BILLING);
        const chain = await this.ledger.lockChain(
          tx,
          user.companyId,
          probe.dealId,
          dto.billingCycleId,
        );
        if (chain === null) throw new ConflictException(MSG_CANNOT_ATTACH);
        await tx.$queryRaw`
          SELECT "id" FROM "Payment" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
        const payment = await tx.payment.findFirst({
          where: { id: paymentId, companyId: user.companyId },
          select: {
            amount: true,
            currency: true,
            billingCycleId: true,
            voidedAt: true,
          },
        });
        if (
          payment === null ||
          payment.billingCycleId !== null ||
          payment.voidedAt !== null ||
          fitProblem(chain.cycle, {
            currency: payment.currency,
            amount: payment.amount,
          }) !== null
        ) {
          throw new ConflictException(MSG_CANNOT_ATTACH);
        }
        const written = await tx.payment.updateMany({
          where: { id: paymentId, billingCycleId: null, voidedAt: null },
          data: { billingCycleId: dto.billingCycleId, attachedAt: new Date() },
        });
        if (written.count !== 1) throw new ConflictException(MSG_CANNOT_ATTACH);
        const actor = { companyId: user.companyId, id: user.id };
        await this.audit.record(tx, actor, [
          {
            action: 'payment.attached',
            entityId: paymentId,
            after: { billingCycleId: dto.billingCycleId },
          },
        ]);
        if (
          await this.ledger.applyWithin(
            tx,
            actor,
            await this.ledger.freshChain(tx, user.companyId, chain),
            paymentId,
          )
        ) {
          activation.engagementId = chain.engagement.id;
        }
      });
      if (activation.engagementId !== null) {
        this.generator.afterActivated(activation.engagementId);
      }
      this.logger.log(
        `[payments:attach] actor=${user.id} payment=${paymentId}`,
      );
      return await this.cycles.detail(user, dto.billingCycleId);
    } catch (error) {
      throw this.fail('attach', error, MSG_SAVE_FAILED);
    }
  }

  // --- proof download -----------------------------------------------------------

  /**
   * Streams the proof after the permission and scope checks. The content is
   * opened before anything is written, so a missing file is a clean 404, and
   * a file whose opening cannot be recorded is not sent.
   */
  async proof(
    user: AuthUser,
    paymentId: string,
  ): Promise<PaymentProofDownload> {
    const held: { opened: OpenedFile | null } = { opened: null };
    try {
      if (!hasPermission(user, DEALS, 'view')) {
        throw new NotFoundException(MSG_NOT_FOUND);
      }
      const row = await this.prisma.payment.findFirst({
        where: { id: paymentId, ...this.scopeWhere(user) },
        select: {
          proofStorageKey: true,
          proofFileName: true,
          proofMimeType: true,
        },
      });
      if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
      if (
        row.proofStorageKey === null ||
        row.proofFileName === null ||
        row.proofMimeType === null
      ) {
        throw new NotFoundException(MSG_NO_PROOF);
      }
      try {
        held.opened = await this.storage.open(row.proofStorageKey);
      } catch (error) {
        if (error instanceof StorageFileMissingError) {
          this.logger.error(
            `[payments:proof] row without file payment=${paymentId}`,
          );
          throw new NotFoundException(MSG_GONE);
        }
        throw error;
      }
      await this.audit.record(this.prisma, user, [
        { action: 'payment.proof_opened', entityId: paymentId },
      ]);
      return {
        stream: held.opened.stream,
        contentType: row.proofMimeType,
        size: held.opened.size,
        disposition: contentDisposition(row.proofFileName, false),
      };
    } catch (error) {
      held.opened?.stream.destroy();
      throw this.fail('proof', error, MSG_LOAD_FAILED);
    }
  }

  // --- helpers ------------------------------------------------------------------

  private scopeWhere(
    user: AuthUser,
    narrowing?: ReportNarrowing,
  ): Prisma.PaymentWhereInput {
    return {
      companyId: user.companyId,
      deal: {
        is: {
          AND: [
            ownerScope(user, DEALS, 'ownerId'),
            ownerScope(user, BILLING, 'ownerId'),
            // A report's own scope and staff filter only narrow.
            ...narrowingClauses(user, narrowing, 'ownerId'),
          ],
        },
      },
    };
  }

  /** The period in the reader's scope, or 404. */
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

  private async probePayment(
    user: AuthUser,
    paymentId: string,
  ): Promise<{
    dealId: string;
    source: 'MANUAL' | 'PROFORMA_MARK' | 'ONLINE';
    proformaId: string | null;
    billingCycleId: string | null;
    voidedAt: Date | null;
  }> {
    if (!hasPermission(user, DEALS, 'view')) {
      throw new NotFoundException(MSG_NOT_FOUND);
    }
    const row = await this.prisma.payment.findFirst({
      where: { id: paymentId, ...this.scopeWhere(user) },
      select: {
        dealId: true,
        source: true,
        proformaId: true,
        billingCycleId: true,
        voidedAt: true,
      },
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    return row;
  }

  private checkProof(file: UploadedBytes): {
    ext: string;
    contentType: string;
  } {
    if (file.buffer.length === 0) throw fieldError('file', MSG_EMPTY_FILE);
    if (file.buffer.length > BILLING_FILE_MAX_BYTES) {
      throw fieldError('file', MSG_TOO_BIG);
    }
    const detected = detectFileType(file.originalname, file.buffer);
    if (detected === null || !PROOF_TYPES.includes(detected.contentType)) {
      throw fieldError('file', MSG_PROOF_TYPE);
    }
    return { ext: detected.ext, contentType: detected.contentType };
  }

  /** After a failed save: the clean-up row decides whether the proof survived. */
  private settleFailedProof(paymentId: string, key: string): Promise<boolean> {
    return settleFailedUpload(
      this.cleanup,
      key,
      async () =>
        (await this.prisma.payment.findFirst({
          where: { id: paymentId },
          select: { id: true },
        })) === null
          ? null
          : true,
      (error) => {
        this.logger.error(
          `[payments:record] could not settle the upload payment=${paymentId}: ${describeSafeError(error)}`,
        );
      },
    ).then((saved) => saved === true);
  }

  /** Closes an open Stripe page of the period's live proforma. Never throws. */
  private async closeCheckouts(
    companyId: string,
    cycleId: string,
    dealId: string,
  ): Promise<void> {
    try {
      const live = await this.prisma.proformaInvoice.findFirst({
        where: {
          companyId,
          billingCycleId: cycleId,
          status: { in: ['DRAFT', 'SENT'] },
        },
        select: { id: true, purpose: true },
      });
      if (live === null) return;
      if (live.purpose === 'FIRST_PAYMENT') {
        await this.online.closeFirstPayment(companyId, dealId);
      } else {
        await this.online.closeOpen(companyId, {
          kind: 'PROFORMA',
          id: live.id,
        });
      }
    } catch (error) {
      this.logger.error(`[payments:close] ${describeSafeError(error)}`);
    }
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
    if (
      hasCode(error, 'P2002') ||
      hasCode(error, 'P2003') ||
      isDeadlock(error)
    ) {
      this.logger.warn(`[payments:${method}] ${describeError(error)}`);
      return new ConflictException(MSG_BUSY);
    }
    if (error instanceof BadRequestException) return error;
    this.logger.error(`[payments:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
