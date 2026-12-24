import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { BillingCyclesService } from '../billing/billing-cycles.service';
import { ListBillingCyclesDto } from '../billing/dto/list-billing-cycles.dto';
import { moneyMonths, moneyTotals } from '../billing/money-months';
import { rankClients, rankStaff } from '../billing/money-ranking';
import { moneyReceivedLines } from '../billing/money-received';
import { PaymentsService } from '../billing/payments.service';
import { TaxInvoicesService } from '../billing/tax-invoices.service';
import { ServiceCyclesService } from '../client-services/service-cycles.service';
import { ListServiceCyclesDto } from '../client-services/dto/service-cycle.dto';
import { OPEN_CYCLE_STATUSES } from '../client-services/service-cycle-rules';
import { ClientsService } from '../clients/clients.service';
import { hasPermission } from '../common/authorization/has-permission';
import {
  narrowestScope,
  reachOf,
} from '../common/authorization/narrowest-scope';
import {
  DASHBOARD_MONEY_MONTHS,
  DASHBOARD_ROWS,
  type DashboardFunnelPeriod,
  type DashboardRankPeriod,
} from '../common/constants';
import { DASHBOARD_RANK_ROWS } from '../common/constants';
import { describeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import { DealsService } from '../deals/deals.service';
import { ListFollowUpsDto } from '../follow-ups/dto/follow-up-fields.dto';
import { FollowUpsService } from '../follow-ups/follow-ups.service';
import { PermissionModule } from '../generated/prisma/client';
import { ListLeadsDto } from '../leads/dto/list-leads.dto';
import { LeadsService } from '../leads/leads.service';
import { ProformasService } from '../proformas/proformas.service';
import { QuotationsService } from '../quotations/quotations.service';
import { SettingsService } from '../settings/settings.service';
import {
  dashboardDays,
  funnelWindow,
  deskRange,
  rankWindow,
  moneyWindow,
  type DashboardDays,
} from './dashboard-days';
import type {
  Dashboard,
  DashboardFollowUpsByOwner,
  DashboardFunnel,
  DashboardLeadSources,
  DashboardLeadsByOwner,
  DashboardMoney,
  DashboardMyRows,
  DashboardMyWork,
  DashboardTopClients,
  DashboardTopStaff,
  DashboardOverview,
} from './dashboard.types';

const MSG_LOAD_FAILED = 'The dashboard could not be loaded';

const LEADS = PermissionModule.LEADS;
const DEALS = PermissionModule.DEALS;
const QUOTATIONS = PermissionModule.QUOTATIONS;
const TASKS = PermissionModule.TASKS;
const BILLING = PermissionModule.BILLING;
const SERVICES = PermissionModule.CLIENT_SERVICES;
const ACCOUNTS = PermissionModule.ACCOUNTS;
const PROFORMAS = PermissionModule.PROFORMAS;

/** Runs `read` when the reader may see the section, else the section is null (never a zero). */
function section<T>(
  allowed: boolean,
  read: () => Promise<T>,
): Promise<T | null> {
  return allowed ? read() : Promise.resolve(null);
}

/** A list query with the DTO's own defaults, so a row list asks exactly what the list page asks. */
function query<T extends object>(Dto: new () => T, fields: Partial<T>): T {
  return Object.assign(new Dto(), fields);
}

/**
 * The dashboard (plan 26). Composition only: every figure and every row comes
 * from a read method of the module that owns the data, which applies its own
 * company and scope rules, so a card or a row never shows what its list would
 * not. This service has no database access of its own and writes nothing. A
 * section the reader may not see is `null`.
 */
@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    private readonly leads: LeadsService,
    private readonly deals: DealsService,
    private readonly quotations: QuotationsService,
    private readonly followUps: FollowUpsService,
    private readonly billing: BillingCyclesService,
    private readonly work: ServiceCyclesService,
    private readonly clients: ClientsService,
    private readonly payments: PaymentsService,
    private readonly taxInvoices: TaxInvoicesService,
    private readonly proformas: ProformasService,
    private readonly settings: SettingsService,
  ) {}

  get(user: AuthUser): Promise<Dashboard> {
    return this.guarded('get', user, () => this.load(user));
  }

  /** The money chart: 12 months of money received and invoiced, per currency. `null` without Billing and Deals View. */
  money(user: AuthUser): Promise<DashboardMoney | null> {
    return this.guarded('money', user, async () => {
      if (!this.canSeeMoney(user)) return null;
      const days = dashboardDays(new Date(), user.company.timezone);
      const window = moneyWindow(days.today);
      const [received, invoiced, tests, currencies] = await Promise.all([
        this.payments.receivedByDay(user, window),
        this.taxInvoices.invoicedByDay(user, window),
        this.payments.testCount(user, window),
        this.settings.currencies(user.companyId),
      ]);
      const series = moneyMonths(
        window.to,
        DASHBOARD_MONEY_MONTHS,
        received,
        invoiced,
        currencies.default,
      );
      return {
        reach: narrowestScope(user, [BILLING, DEALS]),
        from: window.from,
        to: window.to,
        ...series,
        totals: moneyTotals(series.months),
        testPaymentsLeftOut: tests,
      };
    });
  }

  /** The lead funnel for one of the fixed periods. `null` without Leads View. */
  leadFunnel(
    user: AuthUser,
    period: DashboardFunnelPeriod,
  ): Promise<DashboardFunnel | null> {
    return this.guarded('leads', user, async () => {
      if (!hasPermission(user, LEADS, 'view')) return null;
      const days = dashboardDays(new Date(), user.company.timezone);
      const window = funnelWindow(period, days);
      const [counts, stages] = await Promise.all([
        this.leads.funnel(user, window),
        hasPermission(user, DEALS, 'view')
          ? this.deals.defaultStages(user)
          : Promise.resolve(null),
      ]);
      return {
        reach: reachOf(user, LEADS),
        period,
        from: window.from,
        to: window.to,
        ...counts,
        wonStageId: stages?.find((stage) => stage.type === 'WON')?.id ?? null,
      };
    });
  }

  /** Leads received per owner. `null` without Leads View, and for an Own-reach reader. */
  leadsByOwner(
    user: AuthUser,
    range: { from?: string | undefined; to?: string | undefined },
  ): Promise<DashboardLeadsByOwner | null> {
    return this.guarded('leads-by-owner', user, async () => {
      if (!hasPermission(user, LEADS, 'view')) return null;
      const reach = reachOf(user, LEADS);
      if (reach === 'OWN') return null;
      const window = deskRange(
        range,
        dashboardDays(new Date(), user.company.timezone).today,
      );
      const { rows, totals } = await this.leads.countByOwner(user, window);
      return { from: window.from, to: window.to, reach, rows, totals };
    });
  }

  /** Where leads came from. `null` without Leads View; any reach. */
  leadSources(
    user: AuthUser,
    period: DashboardFunnelPeriod,
  ): Promise<DashboardLeadSources | null> {
    return this.guarded('lead-sources', user, async () => {
      if (!hasPermission(user, LEADS, 'view')) return null;
      const days = dashboardDays(new Date(), user.company.timezone);
      const window = funnelWindow(period, days);
      const counts = await this.leads.countBySource(user, window);
      return {
        period,
        from: window.from,
        to: window.to,
        reach: reachOf(user, LEADS),
        ...counts,
      };
    });
  }

  /** Follow-ups due in a range per assignee. `null` without Tasks View and for an Own-reach reader. */
  followUpsByOwner(
    user: AuthUser,
    range: { from?: string | undefined; to?: string | undefined },
  ): Promise<DashboardFollowUpsByOwner | null> {
    return this.guarded('follow-ups-by-owner', user, async () => {
      if (!hasPermission(user, TASKS, 'view')) return null;
      const reach = reachOf(user, TASKS);
      if (reach === 'OWN') return null;
      const window = deskRange(
        range,
        dashboardDays(new Date(), user.company.timezone).today,
      );
      return {
        from: window.from,
        to: window.to,
        reach,
        ...(await this.followUps.countByAssignee(user, window)),
      };
    });
  }

  /** Top clients by money received. `null` without Billing and Deals View. */
  topClients(
    user: AuthUser,
    period: DashboardRankPeriod,
  ): Promise<DashboardTopClients | null> {
    return this.guarded('top-clients', user, async () => {
      if (!this.canSeeMoney(user)) return null;
      const window = rankWindow(
        period,
        dashboardDays(new Date(), user.company.timezone).today,
      );
      const [read, currencies] = await Promise.all([
        this.payments.receivedByDeal(user, [window]),
        this.settings.currencies(user.companyId),
      ]);
      return {
        period,
        from: window.from,
        to: window.to,
        companyCurrency: currencies.default,
        byCurrency: rankClients(
          read.windows[0] ?? [],
          read.deals,
          currencies.default,
          DASHBOARD_RANK_ROWS,
        ),
      };
    });
  }

  /** Top staff (deal owners) by money received, against the period before. */
  topStaff(
    user: AuthUser,
    period: DashboardRankPeriod,
  ): Promise<DashboardTopStaff | null> {
    return this.guarded('top-staff', user, async () => {
      if (!this.canSeeMoney(user)) return null;
      const window = rankWindow(
        period,
        dashboardDays(new Date(), user.company.timezone).today,
      );
      const [read, currencies] = await Promise.all([
        this.payments.receivedByDeal(user, [
          { from: window.from, to: window.to },
          { from: window.previousFrom, to: window.previousTo },
        ]),
        this.settings.currencies(user.companyId),
      ]);
      return {
        period,
        from: window.from,
        to: window.to,
        previousFrom: window.previousFrom,
        previousTo: window.previousTo,
        companyCurrency: currencies.default,
        byCurrency: rankStaff(
          read.windows[0] ?? [],
          read.windows[1] ?? [],
          read.deals,
          currencies.default,
          DASHBOARD_RANK_ROWS,
        ),
      };
    });
  }

  private canSeeMoney(user: AuthUser): boolean {
    return (
      hasPermission(user, BILLING, 'view') && hasPermission(user, DEALS, 'view')
    );
  }

  /**
   * Whatever is not an HttpException, and every 5xx one, becomes this page's own
   * 500 (never the owning module's text); a 4xx passes through unchanged.
   */
  private async guarded<T>(
    method:
      | 'get'
      | 'money'
      | 'leads'
      | 'leads-by-owner'
      | 'lead-sources'
      | 'follow-ups-by-owner'
      | 'top-clients'
      | 'top-staff',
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
        `[dashboard:${method}] user=${user.id} ${
          error instanceof HttpException
            ? `status=${error.getStatus()}`
            : describeError(error)
        }`,
      );
      throw new InternalServerErrorException(MSG_LOAD_FAILED);
    }
  }

  private async load(user: AuthUser): Promise<Dashboard> {
    const days = dashboardDays(new Date(), user.company.timezone);
    // The default pipeline is read once for every section that needs it; the
    // company currency is read beside it.
    const [stages, currencies] = await Promise.all([
      hasPermission(user, DEALS, 'view')
        ? this.deals.defaultStages(user)
        : Promise.resolve(null),
      this.settings.currencies(user.companyId),
    ]);
    const companyCurrency = currencies.default;
    const can = (module: PermissionModule): boolean =>
      hasPermission(user, module, 'view');
    const canMoney = this.canSeeMoney(user);
    // At Own reach a figure and the reader's own figure are one query.
    const own = (module: PermissionModule): boolean =>
      reachOf(user, module) === 'OWN';
    const me = user.id;

    const followUpsAll = section(can(TASKS), () =>
      this.followUps.dueCounts(user, {}),
    );
    const followUpsMine = own(TASKS)
      ? followUpsAll
      : section(can(TASKS), () =>
          this.followUps.dueCounts(user, { assigneeId: me }),
        );
    const workAll = section(can(SERVICES), () => this.work.summary(user, {}));
    const workMine = own(SERVICES)
      ? workAll
      : section(can(SERVICES), () =>
          this.work.summary(
            user,
            { assigneeIds: [me] },
            { withUnassigned: false },
          ),
        );

    const [
      followUpsOverview,
      followUpsOwn,
      workOverview,
      workOwn,
      workStates,
      quotationsOwn,
      quotationsOverview,
      pipelineOwn,
      pipelineOverview,
      leadsOwn,
      leadsOverview,
      receivables,
      clients,
      proformas,
      waiting,
      received,
      dealsCreated,
      followUpRows,
      workRows,
      leadRows,
      billRows,
    ] = await Promise.all([
      followUpsAll,
      followUpsMine,
      workAll,
      workMine,
      section(can(SERVICES), () => this.work.stateCounts(user, {})),
      section(can(QUOTATIONS), () =>
        this.quotations.dashboardCounts(user, {
          dealOwnerId: me,
          today: days.today,
        }),
      ),
      section(can(QUOTATIONS), () =>
        this.quotations.dashboardCounts(user, { today: days.today }),
      ),
      section(can(DEALS), () =>
        this.deals.pipelineSummary(user, { ownerId: me, stages }),
      ),
      section(can(DEALS), () => this.deals.pipelineSummary(user, { stages })),
      section(can(LEADS), () =>
        this.leads.dashboardCounts(user, {
          ownerId: me,
          followUps: true,
          added: null,
        }),
      ),
      section(can(LEADS), () =>
        this.leads.dashboardCounts(user, {
          followUps: false,
          added: {
            thisMonth: { from: days.monthStart, to: days.today },
            lastMonth: { from: days.lastMonthStart, to: days.lastMonthEnd },
            lastMonthToDate: {
              from: days.lastMonthStart,
              to: days.lastMonthSameDay,
            },
          },
        }),
      ),
      section(canMoney, () => this.billing.summary(user, {})),
      section(can(ACCOUNTS), () => this.clients.dashboardCounts(user)),
      section(can(PROFORMAS), () => this.proformas.dashboardCounts(user)),
      section(canMoney, () => this.payments.waitingCount(user)),
      section(canMoney, () =>
        this.payments.receivedByDay(user, {
          from: days.lastMonthStart,
          to: days.today,
        }),
      ),
      section(can(DEALS), () =>
        this.deals.createdCounts(user, {
          thisMonth: { from: days.monthStart, to: days.today },
          lastMonthToDate: {
            from: days.lastMonthStart,
            to: days.lastMonthSameDay,
          },
        }),
      ),
      section(can(TASKS), () =>
        this.followUps.list(
          user,
          query(ListFollowUpsDto, {
            view: 'DUE',
            assigneeIds: [me],
            sort: 'dueAt',
            page: 1,
            limit: DASHBOARD_ROWS,
          }),
        ),
      ),
      section(can(SERVICES), () =>
        this.work.list(
          user,
          query(ListServiceCyclesDto, {
            statuses: [...OPEN_CYCLE_STATUSES],
            assigneeIds: [me],
            sort: 'dueDate',
            order: 'asc',
            page: 1,
            limit: DASHBOARD_ROWS,
          }),
        ),
      ),
      section(can(LEADS), () =>
        this.leads.list(
          user,
          query(ListLeadsDto, {
            statuses: ['NEW'],
            ownerIds: [me],
            sort: '-createdAt',
            page: 1,
            limit: DASHBOARD_ROWS,
          }),
        ),
      ),
      section(canMoney, () =>
        this.billing.list(
          user,
          query(ListBillingCyclesDto, {
            due: ['NEXT_30_DAYS'],
            sort: 'dueDate',
            order: 'asc',
            page: 1,
            limit: DASHBOARD_ROWS,
          }),
        ),
      ),
    ]);

    const nowMs = Date.now();
    const myWork = this.myWork({
      followUps: followUpsOwn,
      work: workOwn,
      quotations: quotationsOwn,
      pipeline: pipelineOwn,
      leads: leadsOwn,
    });
    const overview = this.overview(user, days, {
      leads: leadsOverview,
      pipeline: pipelineOverview,
      receivables,
      work: workOverview,
      states: workStates,
      clients,
      followUps: followUpsOverview,
      quotations: quotationsOverview,
      proformas,
      waiting,
      received,
      dealsCreated,
      companyCurrency,
    });
    const myRows: DashboardMyRows = {
      followUps:
        followUpRows === null
          ? null
          : {
              total: followUpRows.total,
              items: followUpRows.items.map((item) => ({
                id: item.id,
                type: item.type,
                title: item.title,
                dueAt: item.dueAt,
                allDay: item.allDay,
                late: new Date(item.dueAt).getTime() < nowMs,
                record: item.record,
              })),
            },
      work:
        workRows === null
          ? null
          : {
              total: workRows.total,
              items: workRows.items.map((card) => ({
                id: card.id,
                status: card.status,
                dueDate: card.dueDate,
                late: card.overdue,
                periodStart: card.periodStart,
                periodEnd: card.periodEnd,
                frequency: card.frequency,
                service: { id: card.service.id, name: card.service.name },
                client: { id: card.client.id, name: card.client.name },
              })),
            },
      newLeads:
        leadRows === null
          ? null
          : {
              total: leadRows.total,
              items: leadRows.items.map((lead) => ({
                id: lead.id,
                name: lead.name,
                createdAt: lead.createdAt,
                source:
                  lead.source === null
                    ? null
                    : { id: lead.source.id, name: lead.source.name },
              })),
            },
    };
    return {
      ...days,
      companyCurrency,
      me: { id: me },
      myWork,
      myRows,
      overview,
      comingUp: {
        bills:
          billRows === null
            ? null
            : {
                total: billRows.total,
                items: billRows.items.map((bill) => ({
                  id: bill.id,
                  dueDate: bill.dueDate,
                  status: bill.status,
                  currency: bill.currency,
                  outstanding: bill.outstanding,
                  client: { id: bill.client.id, name: bill.client.name },
                })),
              },
      },
    };
  }

  /** What is on the reader's own plate: every query was narrowed to the reader. */
  private myWork(read: {
    followUps: { dueToday: number; late: number } | null;
    work: { overdue: number; dueNext7Days: number } | null;
    quotations: { awaitingAnswer: number; expiringNext7Days: number } | null;
    pipeline: {
      awaitingPayment: number;
      openDeals: number;
      awaitingPaymentStageId: string | null;
      openStageIds: string[];
    } | null;
    leads: {
      notContacted: number;
      followUpLate: number | null;
      followUpToday: number | null;
    } | null;
  }): DashboardMyWork {
    return {
      followUps:
        read.followUps === null
          ? null
          : { dueToday: read.followUps.dueToday, late: read.followUps.late },
      serviceWork:
        read.work === null
          ? null
          : {
              late: read.work.overdue,
              dueNext7Days: read.work.dueNext7Days,
            },
      quotations: read.quotations,
      deals:
        read.pipeline === null
          ? null
          : {
              awaitingPayment: read.pipeline.awaitingPayment,
              open: read.pipeline.openDeals,
              awaitingPaymentStageId: read.pipeline.awaitingPaymentStageId,
              openStageIds: read.pipeline.openStageIds,
            },
      leads:
        read.leads === null
          ? null
          : {
              notContacted: read.leads.notContacted,
              followUpLate: read.leads.followUpLate ?? 0,
              followUpToday: read.leads.followUpToday ?? 0,
            },
    };
  }

  /** Everything the reader may see, labelled by how far their reach goes. */
  private overview(
    user: AuthUser,
    days: DashboardDays,
    read: {
      leads: {
        notContacted: number;
        addedThisMonth: number | null;
        addedLastMonth: number | null;
        addedLastMonthToDate: number | null;
      } | null;
      pipeline: Awaited<ReturnType<DealsService['pipelineSummary']>> | null;
      receivables: Awaited<ReturnType<BillingCyclesService['summary']>> | null;
      work: Awaited<ReturnType<ServiceCyclesService['summary']>> | null;
      states: Awaited<ReturnType<ServiceCyclesService['stateCounts']>> | null;
      clients: { active: number; settingUp: number } | null;
      followUps: { dueToday: number; late: number } | null;
      quotations: {
        awaitingAnswer: number;
        expiringNext7Days: number;
      } | null;
      proformas: { drafts: number } | null;
      waiting: number | null;
      received: Awaited<ReturnType<PaymentsService['receivedByDay']>> | null;
      dealsCreated: Awaited<ReturnType<DealsService['createdCounts']>> | null;
      companyCurrency: string;
    },
  ): DashboardOverview {
    const moneyReach = narrowestScope(user, [BILLING, DEALS]);
    return {
      leads:
        read.leads === null
          ? null
          : {
              reach: reachOf(user, LEADS),
              addedThisMonth: read.leads.addedThisMonth ?? 0,
              addedLastMonth: read.leads.addedLastMonth ?? 0,
              addedLastMonthToDate: read.leads.addedLastMonthToDate ?? 0,
              notContacted: read.leads.notContacted,
            },
      pipeline:
        read.pipeline === null
          ? null
          : {
              reach: reachOf(user, DEALS),
              openDeals: read.pipeline.openDeals,
              withoutAmount: read.pipeline.withoutAmount,
              byCurrency: read.pipeline.byCurrency,
              openStageIds: read.pipeline.openStageIds,
              byStage: read.pipeline.byStage,
              createdThisMonth: read.dealsCreated?.createdThisMonth ?? 0,
              createdLastMonthToDate:
                read.dealsCreated?.createdLastMonthToDate ?? 0,
              wonStageId: read.pipeline.wonStageId,
            },
      receivables:
        read.receivables === null
          ? null
          : { reach: moneyReach, byCurrency: read.receivables.byCurrency },
      serviceWork:
        read.work === null || read.states === null
          ? null
          : {
              reach: reachOf(user, SERVICES),
              late: read.work.overdue,
              dueNext7Days: read.work.dueNext7Days,
              open: read.work.open,
              servicesWithoutAssignee: read.work.servicesWithoutAssignee,
              states: read.states.states,
              waitingDocumentsAll: read.states.waitingDocumentsAll,
            },
      clients:
        read.clients === null
          ? null
          : {
              reach: reachOf(user, ACCOUNTS),
              active: read.clients.active,
              settingUp: read.clients.settingUp,
            },
      followUps:
        read.followUps === null
          ? null
          : {
              reach: reachOf(user, TASKS),
              dueToday: read.followUps.dueToday,
              late: read.followUps.late,
            },
      quotations:
        read.quotations === null
          ? null
          : { reach: reachOf(user, QUOTATIONS), ...read.quotations },
      proformas:
        read.proformas === null
          ? null
          : { reach: reachOf(user, PROFORMAS), drafts: read.proformas.drafts },
      waitingPayments:
        read.waiting === null
          ? null
          : { reach: moneyReach, count: read.waiting },
      moneyReceived:
        read.received === null
          ? null
          : {
              reach: moneyReach,
              byCurrency: moneyReceivedLines(
                read.received,
                days,
                read.companyCurrency,
              ),
            },
    };
  }
}
