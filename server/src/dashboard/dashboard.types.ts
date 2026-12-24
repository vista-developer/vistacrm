/** Mirrored in client/src/types/index.ts (plan 26, 4.1 and A2.4). */
import type { Reach } from '../common/authorization/narrowest-scope';
import type {
  BillingCycleStatus,
  BillingInterval,
  FollowUpType,
  ServiceCycleStatus,
} from '../generated/prisma/client';
import type { ReceivablesSummary } from '../billing/billing.types';
import type {
  MoneyCell,
  MoneyMonth,
  MoneyTotals,
} from '../billing/money-months';
import type { MoneyReceivedLine } from '../billing/money-received';
import type { ReassignEntity } from '../common/constants';
import type {
  DashboardFunnelPeriod,
  DashboardLeadsByOwnerPeriod,
  DashboardRankPeriod,
} from '../common/constants';
import type { OwnerCounts, OwnerLeadRow } from '../leads/lead-by-owner';
import type {
  AssigneeRow,
  StaffCounts,
} from '../follow-ups/follow-up-by-owner';
import type { ClientRank, StaffRank } from '../billing/money-ranking';
import type { SourceRow } from '../leads/lead-source-rank';
import type { MoneyByInterval, StageSummary } from '../deals/pipeline-summary';
import type { AlsoCounted, FunnelCounts } from '../leads/lead-funnel';

export type { Reach, MoneyByInterval, StageSummary, MoneyCell, MoneyMonth };
export type { AlsoCounted, FunnelCounts, MoneyReceivedLine };

export type DashboardMyWork = {
  /** TASKS.view. Assignee is the reader. */
  followUps: { dueToday: number; late: number } | null;
  /** CLIENT_SERVICES.view. Work assigned to the reader. */
  serviceWork: { late: number; dueNext7Days: number } | null;
  /** QUOTATIONS.view. Latest versions, the deal's owner is the reader. */
  quotations: { awaitingAnswer: number; expiringNext7Days: number } | null;
  /** DEALS.view. Owner is the reader, not archived. */
  deals: {
    awaitingPayment: number;
    open: number;
    awaitingPaymentStageId: string | null;
    openStageIds: string[];
  } | null;
  /** LEADS.view. Owner is the reader, not archived. */
  leads: {
    notContacted: number;
    followUpLate: number;
    followUpToday: number;
  } | null;
};

export type DashboardOverview = {
  leads: {
    reach: Reach;
    addedThisMonth: number;
    addedLastMonth: number;
    /** Leads added lastMonthStart..lastMonthSameDay, for a like-for-like comparison. */
    addedLastMonthToDate: number;
    notContacted: number;
  } | null;
  pipeline: {
    reach: Reach;
    openDeals: number;
    withoutAmount: number;
    byCurrency: MoneyByInterval[];
    openStageIds: string[];
    /** Open stages in pipeline order, empty stages included. */
    byStage: StageSummary[];
    /** Deals created this month so far (DEALS scope, archived left out): the deals list with createdFrom/createdTo. */
    createdThisMonth: number;
    /** Deals created last month up to the same day. */
    createdLastMonthToDate: number;
    /** The default pipeline's Won stage, found by type. */
    wonStageId: string | null;
  } | null;
  /** BILLING.view and DEALS.view; the object `GET /billing-cycles/summary` returns with no filters. */
  receivables: {
    reach: Reach;
    byCurrency: ReceivablesSummary['byCurrency'];
  } | null;
  /** CLIENT_SERVICES.view; the object `GET /service-cycles/summary` returns with no filters. */
  serviceWork: {
    reach: Reach;
    late: number;
    dueNext7Days: number;
    open: number;
    servicesWithoutAssignee: number | null;
    /** Open work split for the ring: late + waitingDocuments + inProgress + notStarted = open. */
    states: {
      late: number;
      waitingDocuments: number;
      inProgress: number;
      notStarted: number;
    };
    /** Every open WAITING_DOCUMENTS piece, late or not. */
    waitingDocumentsAll: number;
  } | null;
  /** ACCOUNTS.view; the rules of `GET /clients`. */
  clients: { reach: Reach; active: number; settingUp: number } | null;
  /** TASKS.view. */
  followUps: { reach: Reach; dueToday: number; late: number } | null;
  /** QUOTATIONS.view; latest versions in the reader's scope. */
  quotations: {
    reach: Reach;
    awaitingAnswer: number;
    expiringNext7Days: number;
  } | null;
  /** PROFORMAS.view; proformas in the list's DRAFT state. */
  proformas: { reach: Reach; drafts: number } | null;
  /** BILLING.view and DEALS.view; live payments not on a period yet. */
  waitingPayments: { reach: Reach; count: number } | null;
  /** BILLING.view and DEALS.view; the rules of `GET /payments`. */
  moneyReceived: {
    reach: Reach;
    byCurrency: MoneyReceivedLine[];
  } | null;
};

export type DashboardFollowUpRow = {
  id: string;
  type: FollowUpType;
  title: string | null;
  dueAt: string;
  allDay: boolean;
  /** `dueAt` is before now. */
  late: boolean;
  /** Null when the record is hidden from the reader, as in the list. */
  record: { entity: ReassignEntity; id: string; name: string } | null;
};

export type DashboardWorkRow = {
  id: string;
  status: ServiceCycleStatus;
  dueDate: string;
  late: boolean;
  periodStart: string;
  periodEnd: string | null;
  frequency: BillingInterval;
  service: { id: string; name: string };
  client: { id: string; name: string | null };
};

export type DashboardLeadRow = {
  id: string;
  name: string;
  createdAt: string;
  source: { id: string; name: string } | null;
};

export type DashboardBillRow = {
  id: string;
  dueDate: string;
  status: BillingCycleStatus;
  currency: string;
  /** amount - paidAmount, worked out by billing in `Decimal`. */
  outstanding: string;
  client: { id: string; name: string | null };
};

type Rows<T> = { items: T[]; total: number };

/** The reader's own short lists: slim copies of the owning lists' first rows. */
export type DashboardMyRows = {
  followUps: Rows<DashboardFollowUpRow> | null;
  work: Rows<DashboardWorkRow> | null;
  newLeads: Rows<DashboardLeadRow> | null;
};

export type Dashboard = {
  /** Company today, `YYYY-MM-DD`. */
  today: string;
  monthStart: string;
  lastMonthStart: string;
  lastMonthEnd: string;
  /** The same day of last month, or its last day when that month is shorter. */
  lastMonthSameDay: string;
  /** The CURRENCY setting's default code. */
  companyCurrency: string;
  me: { id: string };
  myWork: DashboardMyWork;
  myRows: DashboardMyRows;
  overview: DashboardOverview;
  comingUp: { bills: Rows<DashboardBillRow> | null };
};

/** `GET /dashboard/money`: the last 12 months of money received and invoiced. */
export type DashboardMoney = {
  reach: Reach;
  from: string;
  to: string;
  /** With any figure in the window; the company currency first. */
  currencies: string[];
  /** Exactly 12, oldest first; every month holds one cell per currency. */
  months: MoneyMonth[];
  /** Sums of the last 6 and of all 12 months, per currency (net + VAT for invoiced). */
  totals: MoneyTotals[];
  /** Test payments left out of every figure (a count only). */
  testPaymentsLeftOut: number;
};

/** `GET /dashboard/leads`. */
export type DashboardFunnel = {
  reach: Reach;
  period: DashboardFunnelPeriod;
  from: string;
  to: string;
  funnel: FunnelCounts;
  alsoCounted: AlsoCounted;
  wonStageId: string | null;
};

/** `GET /dashboard/leads-by-owner`: leads received per owner, now at each status. */
export type DashboardLeadsByOwner = {
  period: DashboardLeadsByOwnerPeriod;
  from: string;
  to: string;
  reach: 'TEAM' | 'COMPANY';
  /** Owners with at least one lead in the period; received desc then name; at most 50. */
  rows: OwnerLeadRow[];
  /** Over every owner in reach, not only the rows shown. */
  totals: OwnerCounts;
};

/** `GET /dashboard/lead-sources`. A `null` source is leads with no source. */
export type DashboardLeadSources = {
  period: DashboardFunnelPeriod;
  from: string;
  to: string;
  reach: Reach;
  rows: SourceRow[];
  others: number;
  total: number;
};

/** `GET /dashboard/follow-ups-by-owner`: open follow-ups per assignee. */
export type DashboardFollowUpsByOwner = {
  reach: 'TEAM' | 'COMPANY';
  rows: AssigneeRow[];
  totals: StaffCounts;
};

/** `GET /dashboard/top-clients`: money received per client, per currency. */
export type DashboardTopClients = {
  period: DashboardRankPeriod;
  from: string;
  to: string;
  companyCurrency: string;
  byCurrency: ClientRank[];
};

/** `GET /dashboard/top-staff`: money received per deal owner, with the period before. */
export type DashboardTopStaff = {
  period: DashboardRankPeriod;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  companyCurrency: string;
  byCurrency: StaffRank[];
};
