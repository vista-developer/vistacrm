import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope, ownerScope } from '../common/authorization/owner-scope';
import {
  narrowingClauses,
  type ReportNarrowing,
} from '../common/authorization/report-narrowing';
import { addLocalDays, companyDay } from '../common/company-time';
import { describeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import {
  PermissionModule,
  Prisma,
  type BillingCycleStatus,
} from '../generated/prisma/client';
import { sortInWords } from '../common/export/export-about';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import {
  BILLING_CYCLE_EXPORT_SPEC,
  describeBillingCycleFilters,
} from './billing-export.columns';
import { BillingExportNames } from './billing-export-names.service';
import type { ExportBillingCyclesDto } from './dto/export-billing.dto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProformasService } from '../proformas/proformas.service';
import { ReminderHistoryService } from '../reminders/reminder-history.service';
import { PeriodDocumentRegistry } from '../sales-documents/period-document.registry';
import type { CycleProforma } from '../proformas/proformas.types';
import { dateOnly, toDate } from '../sales-documents/dates';
import type {
  BillingCycleFilters,
  ListBillingCyclesDto,
} from './dto/list-billing-cycles.dto';
import { clientEmailRows } from './client-email-rows';
import { foldAgeing, type Ageing } from './ageing';
import { REPORT_OWING_ROWS } from '../common/constants';
import { ageingRange, isOverdue, outstandingOf } from './cycle-rules';
import { laterDay } from './payment-reminder-text';
import { fixed } from './engagement-views';
import type {
  BillingCycleDetail,
  BillingCycleRow,
  PaymentView,
  PersonRef,
  ReceivablesSummary,
  TaxInvoiceView,
} from './billing.types';

const BILLING = PermissionModule.BILLING;
const DEALS = PermissionModule.DEALS;
const PROFORMAS = PermissionModule.PROFORMAS;

const MSG_NOT_FOUND = 'Billing period not found';
const MSG_LOAD_FAILED = 'Failed to load billing periods';

const OPEN_STATUSES: BillingCycleStatus[] = ['UNPAID', 'PARTIAL'];

export const CYCLE_ROW_SELECT = {
  id: true,
  sequence: true,
  periodStart: true,
  periodEnd: true,
  dueDate: true,
  currency: true,
  netAmount: true,
  vatAmount: true,
  amount: true,
  paidAmount: true,
  status: true,
  engagement: {
    select: {
      id: true,
      status: true,
      billingInterval: true,
      deal: {
        select: {
          id: true,
          title: true,
          ownerId: true,
          archivedAt: true,
          owner: { select: { id: true, name: true } },
          account: { select: { id: true, name: true } },
        },
      },
    },
  },
  taxInvoices: {
    where: { voidedAt: null },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: 1,
    select: { invoiceNumber: true },
  },
  _count: { select: { taxInvoices: { where: { voidedAt: null } } } },
} satisfies Prisma.BillingCycleSelect;

type CycleRowData = Prisma.BillingCycleGetPayload<{
  select: typeof CYCLE_ROW_SELECT;
}>;

const PERSON = { select: { id: true, name: true } } as const;

const DETAIL_SELECT = {
  ...CYCLE_ROW_SELECT,
  payments: {
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      source: true,
      amount: true,
      currency: true,
      paidOn: true,
      method: true,
      reference: true,
      note: true,
      testMode: true,
      proofStorageKey: true,
      proofFileName: true,
      createdAt: true,
      voidedAt: true,
      voidReason: true,
      proforma: { select: { id: true, number: true } },
      recordedBy: PERSON,
      voidedBy: PERSON,
    },
  },
  taxInvoices: {
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      invoiceNumber: true,
      issueDate: true,
      currency: true,
      subtotal: true,
      vatAmount: true,
      total: true,
      fileName: true,
      size: true,
      createdAt: true,
      sentAt: true,
      voidedAt: true,
      voidReason: true,
      uploadedBy: PERSON,
      voidedBy: PERSON,
    },
  },
} satisfies Prisma.BillingCycleSelect;

type DetailData = Prisma.BillingCycleGetPayload<{
  select: typeof DETAIL_SELECT;
}>;

/**
 * Reads of billing periods (plan 22, 4.1): the list, the receivables summary
 * and one period with its payments and tax invoices. Every query carries the
 * company and the scope of the deal's owner in DEALS and BILLING, ANDed with
 * every filter; out of scope is 404. No writes, no locks.
 */
@Injectable()
export class BillingCyclesService {
  private readonly logger = new Logger(BillingCyclesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly proformas: ProformasService,
    private readonly periodDocuments: PeriodDocumentRegistry,
    private readonly history: ReminderHistoryService,
    private readonly audit: AuditService,
    private readonly names: BillingExportNames,
  ) {}

  async list(
    user: AuthUser,
    query: ListBillingCyclesDto,
  ): Promise<Paginated<BillingCycleRow>> {
    try {
      const empty = {
        items: [],
        total: 0,
        page: query.page,
        limit: query.limit,
      };
      const where = this.readableWhere(user, query);
      const total = await this.prisma.billingCycle.count({ where });
      const skip = (query.page - 1) * query.limit;
      if (skip >= total) return { ...empty, total };
      const ids =
        query.sort === 'outstanding'
          ? await this.idsByOutstanding(where, query, skip)
          : null;
      const rows = await this.prisma.billingCycle.findMany({
        where:
          ids === null ? where : { id: { in: ids }, companyId: user.companyId },
        orderBy: ids === null ? this.orderBy(query) : [{ id: 'asc' }],
        ...(ids === null ? { skip, take: query.limit } : {}),
        select: CYCLE_ROW_SELECT,
      });
      const ordered =
        ids === null
          ? rows
          : ids.flatMap((id) => rows.filter((row) => row.id === id));
      return {
        items: await this.toRows(user, ordered),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error);
    }
  }

  // --- export (plan 27, B2) ---------------------------------------------------

  /** The list's rows; a reader without Deals View sees (and exports) nothing. */
  private readableWhere(
    user: AuthUser,
    query: ListBillingCyclesDto | ExportBillingCyclesDto,
  ): Prisma.BillingCycleWhereInput {
    return hasPermission(user, DEALS, 'view')
      ? this.listWhere(user, query)
      : { id: { in: [] } };
  }

  async exportCount(
    user: AuthUser,
    query: ExportBillingCyclesDto,
  ): Promise<ExportCount> {
    assertCanExport(user, BILLING);
    const where = this.readableWhere(user, query);
    return countExport(
      { logger: this.logger },
      user,
      BILLING_CYCLE_EXPORT_SPEC,
      () => this.prisma.billingCycle.count({ where }),
    );
  }

  async exportFile(
    user: AuthUser,
    query: ExportBillingCyclesDto,
  ): Promise<ExportFile> {
    assertCanExport(user, BILLING);
    const where = this.readableWhere(user, query);
    let byOutstanding: string[] | null = null;
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: BILLING_CYCLE_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.billingCycle.count({ where }),
          page: async (db, skip, take) => {
            if (query.sort === 'outstanding') {
              // Still-to-pay is worked out, so the order is made here.
              byOutstanding ??= await this.allIdsByOutstanding(
                db,
                where,
                query.order,
              );
              const ids = byOutstanding.slice(skip, skip + take);
              const found = await db.billingCycle.findMany({
                where: { id: { in: ids }, companyId: user.companyId },
                select: CYCLE_ROW_SELECT,
              });
              const byId = new Map(found.map((row) => [row.id, row]));
              return this.toRows(
                user,
                ids.flatMap((id) => byId.get(id) ?? []),
              );
            }
            const rows = await db.billingCycle.findMany({
              where,
              orderBy: this.orderBy(query),
              skip,
              take,
              select: CYCLE_ROW_SELECT,
            });
            return this.toRows(user, rows);
          },
        },
        describeFilters: () =>
          describeBillingCycleFilters(query, this.names.lookups(user)),
        search: query.search ?? null,
        sortedBy: sortInWords(
          query.order === 'desc' ? `-${query.sort}` : query.sort,
        ),
        filterDefaults: { order: 'asc' },
      },
    );
  }

  /** Every id of the matching periods, ordered by still-to-pay. */
  private async allIdsByOutstanding(
    db: Prisma.TransactionClient,
    where: Prisma.BillingCycleWhereInput,
    order: 'asc' | 'desc',
  ): Promise<string[]> {
    const light = await db.billingCycle.findMany({
      where,
      select: { id: true, amount: true, paidAmount: true },
    });
    const sign = order === 'asc' ? 1 : -1;
    return light
      .map((row) => ({
        id: row.id,
        left: outstandingOf(row.amount, row.paidAmount),
      }))
      .sort(
        (a, b) => sign * a.left.comparedTo(b.left) || a.id.localeCompare(b.id),
      )
      .map((row) => row.id);
  }

  async summary(
    user: AuthUser,
    query: BillingCycleFilters,
  ): Promise<ReceivablesSummary> {
    try {
      if (!hasPermission(user, DEALS, 'view')) return { byCurrency: [] };
      const today = companyDay(new Date(), user.company.timezone);
      const soon = addLocalDays(today, 30);
      const rows = await this.prisma.billingCycle.findMany({
        where: {
          AND: [this.listWhere(user, query), { status: { in: OPEN_STATUSES } }],
        },
        select: {
          currency: true,
          amount: true,
          paidAmount: true,
          dueDate: true,
        },
      });
      const sums = new Map<
        string,
        {
          outstanding: Prisma.Decimal;
          overdue: Prisma.Decimal;
          soon: Prisma.Decimal;
          periods: number;
          late: number;
        }
      >();
      for (const row of rows) {
        const left = outstandingOf(row.amount, row.paidAmount);
        const sum = sums.get(row.currency) ?? {
          outstanding: new Prisma.Decimal(0),
          overdue: new Prisma.Decimal(0),
          soon: new Prisma.Decimal(0),
          periods: 0,
          late: 0,
        };
        const due = dateOnly(row.dueDate);
        sum.outstanding = sum.outstanding.plus(left);
        if (due < today) {
          sum.overdue = sum.overdue.plus(left);
          sum.late += 1;
        } else if (due <= soon) {
          sum.soon = sum.soon.plus(left);
        }
        sum.periods += 1;
        sums.set(row.currency, sum);
      }
      return {
        byCurrency: [...sums.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([currency, sum]) => ({
            currency,
            outstanding: fixed(sum.outstanding, currency),
            overdue: fixed(sum.overdue, currency),
            dueNext30Days: fixed(sum.soon, currency),
            periods: sum.periods,
            latePeriods: sum.late,
          })),
      };
    } catch (error) {
      throw this.fail('summary', error);
    }
  }

  /**
   * Receivables ageing for the Money report (plan 26 B.5.2): every open period
   * (unpaid or partly paid) in `scopeWhere` plus the report's narrowing, read
   * as `summary` reads them, then put into the ageing buckets as of company
   * today. The late total equals `summary().overdue` and each bucket the
   * list's total for its `due` value. Nothing without DEALS view.
   */
  async ageing(
    user: AuthUser,
    narrowing: ReportNarrowing,
    companyCurrency: string,
  ): Promise<Ageing> {
    try {
      if (!hasPermission(user, DEALS, 'view')) {
        return { byCurrency: [], topOwing: [] };
      }
      const today = companyDay(new Date(), user.company.timezone);
      const rows = await this.prisma.billingCycle.findMany({
        where: {
          AND: [
            this.scopeWhere(user, narrowing),
            { status: { in: OPEN_STATUSES } },
          ],
        },
        select: {
          currency: true,
          amount: true,
          paidAmount: true,
          dueDate: true,
          engagement: {
            select: { account: { select: { id: true, name: true } } },
          },
        },
      });
      return foldAgeing(
        rows.map((row) => ({
          currency: row.currency,
          amount: row.amount,
          paidAmount: row.paidAmount,
          dueDate: dateOnly(row.dueDate),
          client: {
            id: row.engagement.account.id,
            name: row.engagement.account.name,
          },
        })),
        today,
        companyCurrency,
        REPORT_OWING_ROWS,
      );
    } catch (error) {
      throw this.fail('ageing', error);
    }
  }

  async detail(user: AuthUser, id: string): Promise<BillingCycleDetail> {
    try {
      if (!hasPermission(user, DEALS, 'view')) {
        throw new NotFoundException(MSG_NOT_FOUND);
      }
      const row = await this.prisma.billingCycle.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: DETAIL_SELECT,
      });
      if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
      return await this.toDetail(user, row);
    } catch (error) {
      throw this.fail('detail', error);
    }
  }

  /** The newest periods of one setup, for its detail (the caller proved the scope). */
  async forEngagements(
    user: AuthUser,
    engagementIds: readonly string[],
    take: number,
  ): Promise<Map<string, BillingCycleRow[]>> {
    const out = new Map<string, BillingCycleRow[]>();
    if (engagementIds.length === 0 || !hasPermission(user, BILLING, 'view')) {
      return out;
    }
    for (const engagementId of engagementIds) {
      const rows = await this.prisma.billingCycle.findMany({
        where: { ...this.scopeWhere(user), engagementId },
        orderBy: [{ sequence: 'desc' }],
        take,
        select: CYCLE_ROW_SELECT,
      });
      out.set(engagementId, await this.toRows(user, rows));
    }
    return out;
  }

  // --- where and order ----------------------------------------------------------

  /** Company, then the deal's owner in DEALS and BILLING scope. */
  scopeWhere(
    user: AuthUser,
    narrowing?: ReportNarrowing,
  ): Prisma.BillingCycleWhereInput {
    return {
      companyId: user.companyId,
      engagement: {
        is: {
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
        },
      },
    };
  }

  private listWhere(
    user: AuthUser,
    query: BillingCycleFilters,
  ): Prisma.BillingCycleWhereInput {
    const and: Prisma.BillingCycleWhereInput[] = [this.scopeWhere(user)];
    const today = companyDay(new Date(), user.company.timezone);
    const soon = addLocalDays(today, 30);
    if (query.statuses !== undefined && query.statuses.length > 0) {
      and.push({ status: { in: query.statuses } });
    }
    if (query.due !== undefined && query.due.length > 0) {
      and.push({
        OR: query.due.map((bucket): Prisma.BillingCycleWhereInput => {
          switch (bucket) {
            case 'OVERDUE':
              return {
                status: { in: OPEN_STATUSES },
                dueDate: { lt: toDate(today) },
              };
            case 'NEXT_30_DAYS':
              return {
                status: { in: OPEN_STATUSES },
                dueDate: { gte: toDate(today), lte: toDate(soon) },
              };
            case 'LATER':
              return {
                status: { in: OPEN_STATUSES },
                dueDate: { gt: toDate(soon) },
              };
            case 'LATE_1_30':
            case 'LATE_31_60':
            case 'LATE_61_90':
            case 'LATE_OVER_90': {
              const range = ageingRange(bucket, today);
              return {
                status: { in: OPEN_STATUSES },
                dueDate: {
                  ...(range.gte === undefined
                    ? {}
                    : { gte: toDate(range.gte) }),
                  ...(range.lte === undefined
                    ? {}
                    : { lte: toDate(range.lte) }),
                  ...(range.lt === undefined ? {} : { lt: toDate(range.lt) }),
                },
              };
            }
            default: {
              const unreachable: never = bucket;
              return unreachable;
            }
          }
        }),
      });
    }
    if (query.currencies !== undefined && query.currencies.length > 0) {
      and.push({ currency: { in: query.currencies } });
    }
    if (query.accountIds !== undefined && query.accountIds.length > 0) {
      and.push({ engagement: { is: { accountId: { in: query.accountIds } } } });
    }
    if (query.ownerIds !== undefined && query.ownerIds.length > 0) {
      and.push({
        engagement: {
          is: { deal: { is: { ownerId: { in: query.ownerIds } } } },
        },
      });
    }
    if (query.intervals !== undefined && query.intervals.length > 0) {
      and.push({
        engagement: { is: { billingInterval: { in: query.intervals } } },
      });
    }
    const only = query.taxInvoice;
    if (only !== undefined && only.length === 1) {
      and.push(
        only[0] === 'WITH'
          ? { taxInvoices: { some: { voidedAt: null } } }
          : { taxInvoices: { none: { voidedAt: null } } },
      );
    }
    if (query.search !== undefined && query.search !== '') {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({
        OR: [
          { engagement: { is: { deal: { is: { title: contains } } } } },
          {
            engagement: {
              is: { deal: { is: { account: { is: { name: contains } } } } },
            },
          },
          { proformas: { some: { number: contains } } },
          { taxInvoices: { some: { invoiceNumber: contains } } },
        ],
      });
    }
    return { AND: and };
  }

  private orderBy(
    query: ListBillingCyclesDto,
  ): Prisma.BillingCycleOrderByWithRelationInput[] {
    const direction = query.order;
    switch (query.sort) {
      case 'amount':
        return [{ amount: direction }, { id: 'asc' }];
      case 'company':
        return [
          { engagement: { deal: { account: { name: direction } } } },
          { dueDate: 'asc' },
          { id: 'asc' },
        ];
      case 'dueDate':
      case 'outstanding':
        return [{ dueDate: direction }, { id: 'asc' }];
      default: {
        const unreachable: never = query.sort;
        return unreachable;
      }
    }
  }

  /** Still-to-pay is worked out, so that order is made here from two columns. */
  private async idsByOutstanding(
    where: Prisma.BillingCycleWhereInput,
    query: ListBillingCyclesDto,
    skip: number,
  ): Promise<string[]> {
    const light = await this.prisma.billingCycle.findMany({
      where,
      select: { id: true, amount: true, paidAmount: true },
    });
    const sign = query.order === 'asc' ? 1 : -1;
    return light
      .map((row) => ({
        id: row.id,
        left: outstandingOf(row.amount, row.paidAmount),
      }))
      .sort(
        (a, b) => sign * a.left.comparedTo(b.left) || a.id.localeCompare(b.id),
      )
      .slice(skip, skip + query.limit)
      .map((row) => row.id);
  }

  // --- views ------------------------------------------------------------------

  private async toRows(
    user: AuthUser,
    rows: readonly CycleRowData[],
  ): Promise<BillingCycleRow[]> {
    const live = await this.proformas.cycleProformas(
      user,
      rows.map((row) => row.id),
    );
    const today = companyDay(new Date(), user.company.timezone);
    return rows.map((row) => this.toRow(row, live.get(row.id) ?? null, today));
  }

  private toRow(
    row: CycleRowData,
    proforma: CycleProforma | null,
    today: string,
  ): BillingCycleRow {
    const deal = row.engagement.deal;
    const due = dateOnly(row.dueDate);
    return {
      id: row.id,
      sequence: row.sequence,
      periodStart: dateOnly(row.periodStart),
      periodEnd: row.periodEnd === null ? null : dateOnly(row.periodEnd),
      dueDate: due,
      overdue: isOverdue(row.status, due, today),
      currency: row.currency,
      amount: fixed(row.amount, row.currency),
      paidAmount: fixed(row.paidAmount, row.currency),
      outstanding: fixed(
        outstandingOf(row.amount, row.paidAmount),
        row.currency,
      ),
      status: row.status,
      billingInterval: row.engagement.billingInterval,
      client: { id: deal.account.id, name: deal.account.name },
      deal: {
        id: deal.id,
        title: deal.title,
        owner: { id: deal.owner.id, name: deal.owner.name },
      },
      engagement: { id: row.engagement.id, status: row.engagement.status },
      proforma,
      taxInvoices: {
        count: row._count.taxInvoices,
        latestNumber: row.taxInvoices[0]?.invoiceNumber ?? null,
      },
    };
  }

  private async toDetail(
    user: AuthUser,
    row: DetailData,
  ): Promise<BillingCycleDetail> {
    const today = companyDay(new Date(), user.company.timezone);
    const live = await this.proformas.cycleProformas(user, [row.id]);
    const proforma = live.get(row.id) ?? null;
    const deal = row.engagement.deal;
    const canSeeProformas =
      hasPermission(user, PROFORMAS, 'view') &&
      isInScope(user, PROFORMAS, deal.ownerId);
    const livePayments = row.payments.filter(
      (payment) => payment.voidedAt === null,
    );
    const outstanding = outstandingOf(row.amount, row.paidAmount);
    const archived = deal.archivedAt !== null;
    let differs: { number: string } | null = null;
    if (row.sequence === 1 && proforma === null) {
      const facts = await this.proformas.firstPaymentFacts(
        this.prisma,
        user.companyId,
        deal.id,
        { lock: false, received: false },
      );
      if (facts.live !== null && facts.live.billingCycleId === null) {
        differs = { number: facts.live.number };
      }
    }
    // The client's side of the period (plan 23, 4.3): what was sent, what is planned.
    const document =
      (await this.periodDocuments.forPeriods(user.companyId, [row.id])).get(
        row.id,
      ) ?? null;
    const reminderDueDate = laterDay(
      dateOnly(row.dueDate),
      document?.dueOn ?? null,
    );
    const clientEmails = clientEmailRows({
      proforma:
        document === null
          ? null
          : {
              sentAt: document.sentAt,
              contactCount: document.contactCount,
              linkUrl: document.linkUrl,
            },
      history: await this.history.forBillingCycle(user.companyId, row.id),
      dueDay: reminderDueDate,
      timeZone: user.company.timezone,
    });
    const automaticProforma = await this.proformas.periodAutomatic(
      user.companyId,
      row.id,
    );
    const taxInvoiceList: TaxInvoiceView[] = row.taxInvoices.map((invoice) => ({
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      issueDate: dateOnly(invoice.issueDate),
      currency: invoice.currency,
      subtotal: fixed(invoice.subtotal, invoice.currency),
      vatAmount: fixed(invoice.vatAmount, invoice.currency),
      total: fixed(invoice.total, invoice.currency),
      differsFromPeriod: !invoice.total.equals(row.amount),
      fileName: invoice.fileName,
      size: invoice.size,
      uploadedBy: invoice.uploadedBy,
      createdAt: invoice.createdAt.toISOString(),
      sentAt: invoice.sentAt?.toISOString() ?? null,
      voided: this.voided(invoice),
    }));
    const base = this.toRow(
      {
        ...row,
        taxInvoices: row.taxInvoices
          .filter((invoice) => invoice.voidedAt === null)
          .slice(0, 1),
        _count: {
          taxInvoices: row.taxInvoices.filter(
            (invoice) => invoice.voidedAt === null,
          ).length,
        },
      },
      proforma,
      today,
    );
    return {
      ...base,
      netAmount: fixed(row.netAmount, row.currency),
      vatAmount: fixed(row.vatAmount, row.currency),
      payments: row.payments.map((payment) =>
        this.toPayment(payment, canSeeProformas),
      ),
      taxInvoiceList,
      actions: {
        recordPayment:
          hasPermission(user, BILLING, 'create') &&
          outstanding.gt(0) &&
          row.status !== 'WAIVED' &&
          !archived,
        attachTaxInvoice: hasPermission(user, BILLING, 'create'),
        sendTaxInvoice: hasPermission(user, BILLING, 'send'),
        voidItems: hasPermission(user, BILLING, 'delete'),
        createProforma:
          hasPermission(user, PROFORMAS, 'create') &&
          isInScope(user, PROFORMAS, deal.ownerId) &&
          row.sequence >= 2 &&
          row.engagement.billingInterval !== 'ONE_TIME' &&
          outstanding.gt(0) &&
          row.status !== 'WAIVED' &&
          proforma === null &&
          !archived,
      },
      proformaBlocksCard: livePayments.length > 0,
      proformaDiffers: differs,
      clientEmails,
      automaticProforma,
      reminderDueDate,
    };
  }

  private toPayment(
    payment: DetailData['payments'][number],
    canSeeProformas: boolean,
  ): PaymentView {
    return {
      id: payment.id,
      source: payment.source,
      amount: fixed(payment.amount, payment.currency),
      currency: payment.currency,
      paidOn: dateOnly(payment.paidOn),
      method: payment.method,
      reference: payment.reference,
      note: payment.note,
      testMode: payment.testMode,
      proforma:
        payment.proforma === null
          ? null
          : {
              id: canSeeProformas ? payment.proforma.id : null,
              number: payment.proforma.number,
            },
      recordedBy: payment.recordedBy,
      hasProof: payment.proofStorageKey !== null,
      proofFileName: payment.proofFileName,
      voided: this.voided(payment),
      createdAt: payment.createdAt.toISOString(),
    };
  }

  private voided(row: {
    voidedAt: Date | null;
    voidReason: string | null;
    voidedBy: PersonRef | null;
  }): { on: string; by: PersonRef; reason: string } | null {
    if (row.voidedAt === null || row.voidedBy === null) return null;
    return {
      on: row.voidedAt.toISOString(),
      by: row.voidedBy,
      reason: row.voidReason ?? '',
    };
  }

  private fail(method: string, error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    this.logger.error(`[billing:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(MSG_LOAD_FAILED);
  }
}
