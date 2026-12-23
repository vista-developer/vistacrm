/** Mirrored in client/src/types/index.ts (plan 21, 4.4). */
import type { BillingInterval } from '../generated/prisma/client';
import type { ProformaState } from '../proformas/proforma-status';
import type { BillingCycleRow } from './billing.types';

export type EngagementStatus = 'PENDING' | 'ACTIVE' | 'PAUSED' | 'ENDED';
export type BillingCycleStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'WAIVED';
export type { ProformaState };

export type OnboardingBlocker =
  | 'NO_ACCEPTED_QUOTATION'
  | 'ALREADY_SET_UP'
  | 'DEAL_LOST'
  | 'DEAL_ARCHIVED'
  | 'COMPANY_ARCHIVED'
  /** The reader has BILLING create but no CONTACTS view, so cannot tick who gets the bills. */
  | 'NO_CONTACT_ACCESS';

export type OnboardingStart = {
  blocker: OnboardingBlocker | null;
  deal: { id: string; title: string; ownerName: string };
  company: {
    id: string;
    name: string;
    trn: string | null;
    tradeLicenseNumber: string | null;
    phone: string | null;
    website: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    region: string | null;
    postalCode: string | null;
    country: string | null;
    canEdit: boolean;
  };
  quotation: {
    id: string;
    number: string;
    version: number;
    decidedAt: string | null;
    billingInterval: BillingInterval;
    currency: string;
    vatRate: string;
    netAmount: string;
    vatAmount: string;
    total: string;
  } | null;
  firstPayment: {
    proforma: {
      id: string | null;
      number: string;
      state: ProformaState;
      total: string;
      currency: string;
      joins: boolean;
    } | null;
    received: { number: string | null; on: string | null } | null;
  };
  contacts: {
    id: string;
    name: string;
    email: string | null;
    isPrimary: boolean;
    isBillingContact: boolean;
    quotationRecipient: boolean;
  }[];
  hiddenBillingContacts: number;
  services: {
    serviceId: string;
    name: string;
    frequency: BillingInterval;
    fromPackage: string | null;
  }[];
  defaultStartDate: string;
  startDateRange: { min: string; max: string };
};

export type EngagementSummary = {
  id: string;
  status: EngagementStatus;
  billingInterval: BillingInterval;
  startDate: string;
  endDate: string | null;
  currency: string;
  amount: string;
  /** When the first money activated the client; null while waiting. */
  activatedAt: string | null;
  deal: { id: string; title: string };
};

export type DealEngagement = {
  engagement: EngagementSummary | null;
  canStart: boolean;
  blocker: OnboardingBlocker | null;
};

export type EngagementDetail = EngagementSummary & {
  vatRate: string;
  netAmount: string;
  vatAmount: string;
  createdAt: string;
  /** The If-Match version. */
  updatedAt: string;
  createdBy: { id: string; name: string };
  account: { id: string; name: string };
  dealOwner: { id: string; name: string };
  quotation: { id: string; number: string; version: number } | null;
  firstCycle: {
    id: string;
    sequence: number;
    periodStart: string;
    periodEnd: string | null;
    dueDate: string;
    amount: string;
    paidAmount: string;
    status: BillingCycleStatus;
    proforma: {
      id: string | null;
      number: string;
      state: ProformaState;
    } | null;
  };
  firstPaymentReceived: { on: string | null } | null;
  /**
   * A live first proforma that is not joined to this period because it asks
   * for other figures (plan 21, 5.5); null when none. Additive to plan 4.4.
   */
  firstProformaDiffers: { number: string } | null;
  /** The newest 12 periods, newest first (plan 22, 4.3). */
  cycles: BillingCycleRow[];
  services: {
    id: string;
    serviceId: string;
    name: string;
    frequency: BillingInterval;
    status: 'WAITING' | 'ACTIVE' | 'PAUSED' | 'ENDED';
    assignee: { id: string; name: string } | null;
  }[];
  billingContacts: { id: string; name: string; email: string | null }[];
  hiddenBillingContacts: number;
  actions: { edit: boolean; cancel: boolean };
};
