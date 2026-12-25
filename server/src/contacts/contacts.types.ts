import type { AccountRef } from '../accounts/accounts.types';
import type { TagRef } from '../tags/tags.types';
import type { PersonRef, UserRef } from '../users/users.types';

export type { Paginated } from '../common/types/paginated';
export type { AccountRef, TagRef, UserRef };

/** A contact of a company as the client setup lists it (plan 21, 4.4). */
export type BillingContactOption = {
  id: string;
  name: string;
  email: string | null;
  isPrimary: boolean;
  isBillingContact: boolean;
};

/** The contacts of a company the reader may see, and how many billing ones they may not. */
export type BillingContactsView = {
  contacts: BillingContactOption[];
  hiddenBilling: number;
};

/** What a change of the billing ticks did. Ids only. */
export type BillingContactChange = {
  /** Visible billing contacts before and after, sorted. */
  before: string[];
  after: string[];
};

export type ContactSummary = {
  id: string;
  firstName: string;
  lastName: string | null;
  /** "First Last", built on the server. */
  name: string;
  jobTitle: string | null;
  email: string | null;
  /** E.164. */
  phone: string | null;
  /** Null when there is no company or it is not visible to the user. */
  account: AccountRef | null;
  /** Linked to a company the user cannot see. */
  accountHidden: boolean;
  isPrimary: boolean;
  isBillingContact: boolean;
  /** Asked for documents for service work (plan 25). */
  isDocumentsContact: boolean;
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

export type ContactDetail = ContactSummary & { createdBy: UserRef };

export type ContactDuplicateReason = 'EMAIL' | 'PHONE' | 'NAME';

export type ContactDuplicateMatch = {
  id: string;
  name: string;
  archived: boolean;
  account: AccountRef | null;
  owner: UserRef;
  reasons: ContactDuplicateReason[];
};

export type ContactDuplicates = {
  /** In scope only, max 5. */
  matches: ContactDuplicateMatch[];
  /** Out-of-scope matches: one total, no names and no reasons. */
  hiddenCount: number;
};

/** A contact a document may be emailed to (plan 19, 5.8): has an email, not archived. */
export type ContactEmailOption = {
  id: string;
  name: string;
  email: string;
  isPrimary: boolean;
  isBillingContact: boolean;
};
