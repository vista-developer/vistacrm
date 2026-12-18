import type { AccountRef } from '../accounts/accounts.types';
import type {
  BillingInterval,
  DealLostReason,
  VatMode,
} from '../generated/prisma/client';
import type { StageRef } from '../pipelines/pipelines.types';
import type { TagRef } from '../tags/tags.types';
import type { UserRef } from '../users/users.types';

export type { Paginated } from '../common/types/paginated';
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
  owner: UserRef;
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

export type DealDetail = DealListItem & { createdBy: UserRef };

export type DealBoard = {
  columns: { stage: StageRef; items: DealListItem[]; total: number }[];
};

export type DealStageMove = {
  id: string;
  from: StageRef | null;
  to: StageRef;
  by: UserRef;
  at: string;
};
