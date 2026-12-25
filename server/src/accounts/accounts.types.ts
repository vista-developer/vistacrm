import type { AccountStatus } from '../generated/prisma/client';
import type { TagRef } from '../tags/tags.types';
import type { PersonRef, UserRef } from '../users/users.types';

export type { Paginated } from '../common/types/paginated';
export type { AccountStatus, TagRef, UserRef };

export type AccountRef = {
  id: string;
  name: string;
  status: AccountStatus;
  archived: boolean;
};

export type AccountSummary = {
  id: string;
  name: string;
  website: string | null;
  domain: string | null;
  status: AccountStatus;
  industry: string | null;
  size: string | null;
  city: string | null;
  country: string | null;
  owner: PersonRef;
  tags: TagRef[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  actions: {
    edit: boolean;
    archive: boolean;
    unarchive: boolean;
    reassign: boolean;
  };
};

export type AccountDetail = AccountSummary & {
  trn: string | null;
  tradeLicenseNumber: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  region: string | null;
  postalCode: string | null;
  createdBy: UserRef;
  /** Null when there is no parent or the parent is out of scope. */
  parent: AccountRef | null;
  parentHidden: boolean;
  /** In-scope, non-archived children only, max 50. */
  children: AccountRef[];
};

export type DuplicateReason = 'NAME' | 'DOMAIN' | 'TRN';

export type AccountDuplicateMatch = AccountRef & {
  domain: string | null;
  owner: UserRef;
  reasons: DuplicateReason[];
};

export type AccountDuplicates = {
  matches: AccountDuplicateMatch[];
  /** Matches outside the user's scope: count only. */
  hiddenCount: number;
};

export type AccountOption = { id: string; name: string; domain: string | null };
