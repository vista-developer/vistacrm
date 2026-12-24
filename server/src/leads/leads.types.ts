import type { LeadSourceOption } from '../lead-sources/lead-sources.types';
import type {
  LeadStatus,
  LeadUnqualifiedReason,
} from '../generated/prisma/client';
import type { TagRef } from '../tags/tags.types';
import type { UserRef } from '../users/users.types';

export type { Paginated } from '../common/types/paginated';
export type {
  LeadSourceOption,
  LeadStatus,
  LeadUnqualifiedReason,
  TagRef,
  UserRef,
};

export type IntakeAnswer = { question: string; answer: string };

export type LeadListItem = {
  id: string;
  name: string;
  companyName: string | null;
  jobTitle: string | null;
  email: string | null;
  phone: string | null;
  status: LeadStatus;
  source: LeadSourceOption | null;
  owner: UserRef;
  tags: TagRef[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Earliest due date of its open follow-ups (a copy kept by the leads module). */
  nextFollowUpAt: string | null;
  actions: {
    edit: boolean;
    reassign: boolean;
    archive: boolean;
    unarchive: boolean;
  };
};

export type ConversionRef = { id: string; name: string };

export type LeadConversion = {
  at: string;
  account: ConversionRef | null;
  contact: ConversionRef | null;
  /** Null when there is none or the reader cannot see it. */
  deal: ConversionRef | null;
};

export type LeadDetail = Omit<LeadListItem, 'actions'> & {
  conversion: LeadConversion | null;
  requirement: string | null;
  /** As stored; empty when there are none. */
  intakeAnswers: IntakeAnswer[];
  /** Usable number for tel: and WhatsApp; null when the phone is not usable. */
  phoneE164: string | null;
  unqualifiedReason: LeadUnqualifiedReason | null;
  unqualifiedNote: string | null;
  /** Null: the lead was added automatically. */
  createdBy: UserRef | null;
  actions: LeadListItem['actions'] & {
    addNote: boolean;
    undoConversion: boolean;
  };
};

export type LeadDuplicateReason = 'EMAIL' | 'PHONE' | 'COMPANY_NAME' | 'DOMAIN';

export type LeadDuplicateMatch = {
  entity: 'LEAD' | 'CONTACT' | 'ACCOUNT';
  id: string;
  name: string;
  /** Company name (lead, contact) or domain (company). */
  detail: string | null;
  /** Leads only. */
  leadStatus: LeadStatus | null;
  archived: boolean;
  owner: UserRef;
  reasons: LeadDuplicateReason[];
};

export type LeadDuplicates = {
  /** In scope only. */
  matches: LeadDuplicateMatch[];
  /** One total over the checks that ran: no type, name, owner or reason. */
  hiddenCount: number;
};

/** What the dashboard reads of the leads list (plan 26); each is the list's `total` for its filters. */
export type LeadDashboardCounts = {
  /** `status=NEW`. */
  notContacted: number;
  /** `followup=OVERDUE`; null when not asked for. */
  followUpLate: number | null;
  /** `followup=TODAY`; null when not asked for. */
  followUpToday: number | null;
  /** `added=<monthStart>..<today>`; null when not asked for. */
  addedThisMonth: number | null;
  addedLastMonth: number | null;
  /** `added=<lastMonthStart>..<lastMonthSameDay>`; null when not asked for. */
  addedLastMonthToDate: number | null;
};
