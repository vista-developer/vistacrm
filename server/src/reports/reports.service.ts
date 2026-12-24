import {
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { BillingCyclesService } from '../billing/billing-cycles.service';
import { monthKeys, moneyMonths } from '../billing/money-months';
import { rankClients, rankStaff } from '../billing/money-ranking';
import { PaymentsService } from '../billing/payments.service';
import { TaxInvoicesService } from '../billing/tax-invoices.service';
import { ServiceCyclesService } from '../client-services/service-cycles.service';
import { NO_OUTCOMES } from '../client-services/service-cycle-rules';
import { hasPermission } from '../common/authorization/has-permission';
import type { ReportNarrowing } from '../common/authorization/report-narrowing';
import { companyDay } from '../common/company-time';
import { REPORT_RANK_ROWS } from '../common/constants';
import { describeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import { DealsService } from '../deals/deals.service';
import { PermissionModule } from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import { SettingsService } from '../settings/settings.service';
import type {
  MoneyReportDto,
  SalesReportDto,
  ServiceWorkReportDto,
} from './dto/report.dto';
import { periodTotals, reportCurrencies } from './report-money';
import { monthSpan, previousWindow, reportPeriod } from './report-period';
import { canSeeMoneyReport, reportLinks, reportReach } from './report-scope';
import type {
  MoneyReport,
  ReportBase,
  SalesReport,
  ServiceWorkReport,
} from './reports.types';

const LEADS = PermissionModule.LEADS;
const DEALS = PermissionModule.DEALS;
const BILLING = PermissionModule.BILLING;
const SERVICES = PermissionModule.CLIENT_SERVICES;
const REPORTS = PermissionModule.REPORTS;

const MSG_CANNOT_SEE = "You can't see this report";
const MSG_LOAD_FAILED = 'The report could not be loaded';

type ReportName = 'sales' | 'money' | 'service-work';

/**
 * The reports (plan 26 B). Composition only: every figure comes from a read
 * method of the module that owns the data, called with the Reports scope and
 * the page's staff filter as a narrowing, so each figure is inside both the
 * module's reach and the Reports reach. This service has no database access
 * of its own, writes nothing, emits nothing and writes no audit row.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly leads: LeadsService,
    private readonly deals: DealsService,
    private readonly cycles: BillingCyclesService,
    private readonly payments: PaymentsService,
    private readonly taxInvoices: TaxInvoicesService,
    private readonly work: ServiceCyclesService,
    private readonly settings: SettingsService,
  ) {}

  sales(user: AuthUser, query: SalesReportDto): Promise<SalesReport> {
    return this.guarded('sales', user, async () => {
      const canLeads = hasPermission(user, LEADS, 'view');
      const canDeals = hasPermission(user, DEALS, 'view');
      if (!canLeads && !canDeals) throw new ForbiddenException(MSG_CANNOT_SEE);
      const period = reportPeriod(query);
      const base = await this.base(user, period);
      const ownerIds = nonEmpty(query.ownerIds);
      const narrowing: ReportNarrowing = { alsoScope: REPORTS, ownerIds };
      const stages = canDeals ? await this.deals.defaultStages(user) : null;
      const [leads, closed, open] = await Promise.all([
        canLeads
          ? this.leads.report(user, period, {
              ...narrowing,
              sourceIds: nonEmpty(query.sourceIds),
            })
          : Promise.resolve(null),
        canDeals
          ? this.deals.closedSummary(user, period, { ...narrowing, stages })
          : Promise.resolve(null),
        canDeals
          ? this.deals.pipelineSummary(user, { ...narrowing, stages })
          : Promise.resolve(null),
      ]);
      return {
        ...base,
        leads:
          leads === null
            ? null
            : {
                reach: reportReach(user, [LEADS]),
                links: reportLinks(user, [LEADS], ownerIds),
                ...leads,
              },
        closedDeals:
          closed === null
            ? null
            : {
                reach: reportReach(user, [DEALS]),
                links: reportLinks(user, [DEALS], ownerIds),
                ...closed,
              },
        openDeals:
          open === null
            ? null
            : {
                reach: reportReach(user, [DEALS]),
                links: reportLinks(user, [DEALS], ownerIds),
                openDeals: open.openDeals,
                withoutAmount: open.withoutAmount,
                byCurrency: open.byCurrency,
                openStageIds: open.openStageIds,
                awaitingPaymentStageId: open.awaitingPaymentStageId,
                byStage: open.byStage,
              },
      };
    });
  }

  money(user: AuthUser, query: MoneyReportDto): Promise<MoneyReport> {
    return this.guarded('money', user, async () => {
      if (
        !hasPermission(user, BILLING, 'view') ||
        !hasPermission(user, DEALS, 'view') ||
        !canSeeMoneyReport(user)
      ) {
        throw new ForbiddenException(MSG_CANNOT_SEE);
      }
      const period = reportPeriod(query);
      const ownerIds = nonEmpty(query.ownerIds);
      const narrowing: ReportNarrowing = { alsoScope: REPORTS, ownerIds };
      const previous = previousWindow(period.from, period.to);
      const base = await this.base(user, period);
      const [received, invoiced, tests, ranked, ageing] = await Promise.all([
        this.payments.receivedByDay(user, period, narrowing),
        this.taxInvoices.invoicedByDay(user, period, narrowing),
        this.payments.testCount(user, period, narrowing),
        this.payments.receivedByDeal(
          user,
          [period, { from: previous.previousFrom, to: previous.previousTo }],
          narrowing,
        ),
        this.cycles.ageing(user, narrowing, base.companyCurrency),
      ]);
      const series = moneyMonths(
        period.to,
        monthSpan(period.from, period.to),
        received,
        invoiced,
        base.companyCurrency,
      );
      const topClients = rankClients(
        ranked.windows[0] ?? [],
        ranked.deals,
        base.companyCurrency,
        REPORT_RANK_ROWS,
      );
      const topStaff = rankStaff(
        ranked.windows[0] ?? [],
        ranked.windows[1] ?? [],
        ranked.deals,
        base.companyCurrency,
        REPORT_RANK_ROWS,
      );
      return {
        ...base,
        reach: reportReach(user, [BILLING, DEALS]),
        links: reportLinks(user, [BILLING, DEALS], ownerIds),
        currencies: reportCurrencies(
          base.companyCurrency,
          series.currencies,
          ageing.byCurrency.map((line) => line.currency),
          topClients.map((rank) => rank.currency),
          topStaff.map((rank) => rank.currency),
        ),
        months: series.months,
        totals: periodTotals(series.months),
        testPaymentsLeftOut: tests,
        topClients,
        topStaff: {
          previousFrom: previous.previousFrom,
          previousTo: previous.previousTo,
          byCurrency: topStaff,
        },
        receivables: ageing,
      };
    });
  }

  serviceWork(
    user: AuthUser,
    query: ServiceWorkReportDto,
  ): Promise<ServiceWorkReport> {
    return this.guarded('service-work', user, async () => {
      if (!hasPermission(user, SERVICES, 'view')) {
        throw new ForbiddenException(MSG_CANNOT_SEE);
      }
      const period = reportPeriod(query);
      const assigneeIds = nonEmpty(query.assigneeIds);
      const [base, read] = await Promise.all([
        this.base(user, period),
        this.work.outcomes(user, period, {
          alsoScope: REPORTS,
          assigneeIds,
          serviceIds: nonEmpty(query.serviceIds),
        }),
      ]);
      const found = new Map(read.months.map((row) => [row.month, row]));
      return {
        ...base,
        today: read.today,
        reach: reportReach(user, [SERVICES]),
        links: reportLinks(user, [SERVICES], assigneeIds),
        totals: read.totals,
        months: monthKeys(period.to, monthSpan(period.from, period.to)).map(
          (month) => found.get(month) ?? { month, ...NO_OUTCOMES },
        ),
        byService: read.byService,
        byPerson: read.byPerson,
      };
    });
  }

  private async base(
    user: AuthUser,
    period: { from: string; to: string },
  ): Promise<ReportBase> {
    const currencies = await this.settings.currencies(user.companyId);
    return {
      from: period.from,
      to: period.to,
      today: companyDay(new Date(), user.company.timezone),
      companyCurrency: currencies.default,
    };
  }

  /**
   * Whatever is not an HttpException, and every 5xx one, becomes this page's
   * own 500 (never the owning module's text); a 4xx passes through unchanged
   * (400 on a date, 403, 422 for too much work). Ids and counts only in logs.
   */
  private async guarded<T>(
    name: ReportName,
    user: AuthUser,
    run: () => Promise<T>,
  ): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500) {
        throw error;
      }
      this.logger.error(
        `[reports:${name}] user=${user.id} ${
          error instanceof HttpException
            ? `status=${error.getStatus()}`
            : describeError(error)
        }`,
      );
      throw new InternalServerErrorException(MSG_LOAD_FAILED);
    }
  }
}

/** A staff or filter id list; none given (or empty) means no filter. */
function nonEmpty(ids: string[] | undefined): string[] | undefined {
  return ids === undefined || ids.length === 0 ? undefined : ids;
}
