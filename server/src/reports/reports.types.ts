/** Mirrored in client/src/types/index.ts (plan 26 B.4.2). */
import type { AgeingBucket } from '../common/constants';
import type { Reach } from '../common/authorization/narrowest-scope';
import type { Ageing } from '../billing/ageing';
import type { ClientRank, StaffRank } from '../billing/money-ranking';
import type { MoneyCell, MoneyMonth } from '../billing/money-months';
import type { ClosedDeals } from '../deals/closed-deals';
import type { PipelineSummary } from '../deals/deals.types';
import type { LeadReport } from '../leads/lead-report';
import type { ServiceOutcomeCounts } from '../client-services/service-cycle-rules';
import type { ReportLinks } from './report-scope';

export type { AgeingBucket, Reach, ReportLinks };

export type ReportBase = {
  from: string;
  to: string;
  today: string;
  companyCurrency: string;
};

// ---- Sales ----
export type SalesReport = ReportBase & {
  leads:
    | ({
        /** Narrowest of REPORTS and LEADS. */
        reach: Reach;
        links: ReportLinks;
      } & LeadReport)
    | null;
  /** Null without DEALS view. */
  closedDeals:
    | ({
        /** Narrowest of REPORTS and DEALS. */
        reach: Reach;
        links: ReportLinks;
        wonStageId: string | null;
        lostStageId: string | null;
      } & ClosedDeals)
    | null;
  /** Today, not limited to the period. Null without DEALS view. */
  openDeals:
    | (Pick<
        PipelineSummary,
        | 'openDeals'
        | 'withoutAmount'
        | 'byCurrency'
        | 'openStageIds'
        | 'awaitingPaymentStageId'
        | 'byStage'
      > & { reach: Reach; links: ReportLinks })
    | null;
};

// ---- Money ----
export type MoneyReport = ReportBase & {
  /** Narrowest of REPORTS, BILLING and DEALS. */
  reach: Reach;
  links: ReportLinks;
  /** Any figure below; company currency first, then A to Z. */
  currencies: string[];
  /** Every month touching the period, empty ones included. */
  months: MoneyMonth[];
  totals: MoneyCell[];
  testPaymentsLeftOut: number;
  topClients: ClientRank[];
  topStaff: {
    previousFrom: string;
    previousTo: string;
    byCurrency: StaffRank[];
  };
  /** As of company today; the period does not apply. */
  receivables: Ageing;
};

// ---- Service work ----
export type ServiceWorkReport = ReportBase & {
  /** Narrowest of REPORTS and CLIENT_SERVICES. */
  reach: Reach;
  /** The ids go into `who`. */
  links: ReportLinks;
  totals: ServiceOutcomeCounts;
  months: ({ month: string } & ServiceOutcomeCounts)[];
  byService: ({
    service: { id: string; name: string };
  } & ServiceOutcomeCounts)[];
  byPerson: ({
    person: { id: string; name: string; active: boolean };
  } & ServiceOutcomeCounts)[];
};
