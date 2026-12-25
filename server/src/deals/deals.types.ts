import type { AccountRef } from '../accounts/accounts.types';
import type {
  BillingInterval,
  DealLostReason,
  PipelineStageType,
  VatMode,
} from '../generated/prisma/client';
import type { StageRef } from '../pipelines/pipelines.types';
import type { MoneyByInterval, StageSummary } from './pipeline-summary';
import type { TagRef } from '../tags/tags.types';
import type { PersonRef, UserRef } from '../users/users.types';

export type { Paginated } from '../common/types/paginated';
export type { MoneyByInterval, StageSummary };
export type {
  AccountRef,
  BillingInterval,
  DealLostReason,
  VatMode,
  StageRef,
  TagRef,
  UserRef,
};

/** The linked service or package, by its current name (a link, not a copy). */
export type DealCatalogItem = {
  kind: 'SERVICE' | 'PACKAGE';
  id: string;
  name: string;
  archived: boolean;
};

/** Mirrored in client/src/types/index.ts. */
export type DealListItem = {
  id: string;
  title: string;
  /** Price of one billing period, two decimals. Null: not known yet. */
  amount: string | null;
  currency: string;
  billingInterval: BillingInterval;
  /** Whether `amount` is the net (ADDED) or the total (INCLUDED). */
  vatMode: VatMode;
  /** Percent, two decimals; null exactly when amount is null. */
  vatRate: string | null;
  /** The revenue figure; forecasts sum this, never amount. */
  netAmount: string | null;
  vatAmount: string | null;
  /** netAmount + vatAmount, computed on read. */
  totalAmount: string | null;
  catalogItem: DealCatalogItem | null;
  /** YYYY-MM-DD. */
  expectedCloseDate: string | null;
  stage: StageRef;
  /** Null: a company the reader cannot see (no name, no id). */
  account: AccountRef | null;
  contact: { id: string; name: string; archived: boolean } | null;
  /** Has a contact the reader cannot see. */
  contactHidden: boolean;
  lostReason: DealLostReason | null;
  lostNote: string | null;
  closedAt: string | null;
  owner: PersonRef;
  tags: TagRef[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  actions: {
    edit: boolean;
    move: boolean;
    reassign: boolean;
    archive: boolean;
    unarchive: boolean;
  };
};

export type DealDetail = DealListItem & {
  createdBy: UserRef;
  /** The ACCEPTED quotation whose figures the deal follows; null when none. */
  valueFromQuotation: { id: string; number: string; version: number } | null;
};

export type DealBoard = {
  columns: { stage: StageRef; items: DealListItem[]; total: number }[];
};

export type DealStageMove = {
  id: string;
  from: StageRef | null;
  to: StageRef;
  by: UserRef | null;
  at: string;
};

/**
 * What a quotation needs from its deal, read under the deal's lock (plan 19,
 * 5.8). The deal is locked FOR NO KEY UPDATE, so two quotation writes on one
 * deal run one after the other.
 */
export type QuotationDealFacts = {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  accountId: string;
  accountName: string;
  stageType: PipelineStageType;
  archived: boolean;
  currency: string;
  billingInterval: BillingInterval;
  /** Two decimals, or null when no price is known yet. */
  amount: string | null;
  vatMode: VatMode;
  serviceId: string | null;
  packageId: string | null;
  primaryContactId: string | null;
};

/** The dashboard's open-deal figures (plan 26). Mirrored in client/src/types/index.ts. */
export type PipelineSummary = {
  /** Open deals, archived left out: the count `/deals?stage=<openStageIds>` shows. */
  openDeals: number;
  /** Deals in the Awaiting Payment stage. */
  awaitingPayment: number;
  /** Open deals with no amount yet. */
  withoutAmount: number;
  byCurrency: MoneyByInterval[];
  /** Every current stage of type OPEN, Awaiting Payment included. */
  openStageIds: string[];
  /** Found by its system key, never by name; null when the stage is gone. */
  awaitingPaymentStageId: string | null;
  /** Open stages in pipeline order, empty stages included (plan 26 A2). */
  byStage: StageSummary[];
  /** The default pipeline's Won stage, found by type; null without a pipeline. */
  wonStageId: string | null;
};
