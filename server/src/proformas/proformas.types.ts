/** Mirrored in client/src/types/index.ts (plan 20, 4.5). */
import type {
  BillingCycleStatus,
  BillingInterval,
  PaymentMethod,
  Prisma,
} from '../generated/prisma/client';
import type {
  FirstPaymentState,
  GatewayMode,
} from '../online-payments/online-payments.types';
import type {
  QuotationDealRef,
  QuotationLine,
  QuotationPayment,
  QuotationTotalsView,
} from '../quotations/quotations.types';
import type { AutoProformaViewData } from './auto-proforma-rules';
import type { ProformaActions, ProformaState } from './proforma-status';

export type { Paginated } from '../common/types/paginated';
export type { ProformaState };

export type ProformaPurposeName = 'FIRST_PAYMENT' | 'LATER_PERIOD';

/** The deal's live first-payment proforma, for billing (plan 21, 5.5). */
export type LiveFirstProforma = {
  id: string;
  number: string;
  status: 'DRAFT' | 'SENT';
  currency: string;
  total: Prisma.Decimal;
  /** The period it is joined to, or null. */
  billingCycleId: string | null;
};

/** What billing needs to know about the first payment of a deal. */
export type FirstPaymentFacts = {
  live: LiveFirstProforma | null;
  /** Null unless asked for: the money that arrived from every place it can. */
  received: FirstPaymentState | null;
};

/** The proforma billed against one period, as the engagement shows it. */
export type CycleProforma = {
  /** Null when the reader may not open proformas. */
  id: string | null;
  number: string;
  state: ProformaState;
};

export type ProformaListItem = {
  id: string;
  number: string;
  state: ProformaState;
  /** The payment that makes it Paid or Processing was a test payment. */
  testMode: boolean;
  purpose: ProformaPurposeName;
  /** YYYY-MM-DD. */
  periodStart: string | null;
  periodEnd: string | null;
  billingInterval: BillingInterval;
  currency: string;
  total: string;
  /** Company day, YYYY-MM-DD. */
  dueOn: string;
  paidOn: string | null;
  sentAt: string | null;
  createdAt: string;
  deal: QuotationDealRef;
};

export type ProformaDetail = ProformaListItem & {
  /** For If-Match. */
  updatedAt: string;
  /** A send lease is active. */
  sending: boolean;
  attentionName: string | null;
  note: string | null;
  /** What is recorded on the period this proforma bills; null when it has none (plan 22). */
  periodMoney: {
    currency: string;
    total: string;
    paid: string;
    status: BillingCycleStatus;
  } | null;
  /** The lines are the accepted quotation's and can't be changed (5.3). */
  linesLocked: boolean;
  items: QuotationLine[];
  totals: QuotationTotalsView;
  quotation: {
    id: string;
    number: string;
    version: number;
    total: string;
    canOpen: boolean;
  } | null;
  /** Null: made by the system after an online acceptance. */
  createdBy: { id: string; name: string } | null;
  /** Null on a sent one the system issued. */
  sentBy: { id: string; name: string } | null;
  /** True too when the automatic email went out. */
  sentByEmail: boolean | null;
  /** How the automatic first proforma went. Null when a person made it. */
  automatic: AutoProformaViewData | null;
  cancelled: { at: string; by: { id: string; name: string } } | null;
  paidByHand: {
    on: string;
    method: PaymentMethod;
    reference: string | null;
    by: { id: string; name: string };
  } | null;
  /**
   * Addition to the plan's shape (plan 20, 5.7): the first payment arrived
   * through the accepted quotation's own link, shown as "Paid through
   * quotation {number}". Null otherwise.
   */
  paidThrough: { kind: 'QUOTATION'; number: string } | null;
  hasBankDetails: boolean;
  actions: ProformaActions;
  online: {
    gateway: GatewayMode;
    /** The address needs PROFORMAS send. */
    link: {
      url: string | null;
      createdAt: string;
      firstOpenedAt: string | null;
      allowPayment: boolean;
    } | null;
    /** False: the amount or currency can't be taken online, whatever the switch says. */
    canPayAmount: boolean;
    /** Newest first. */
    payments: DocumentPayment[];
  };
};

export type DealProformas = {
  /** Newest first. */
  items: ProformaListItem[];
  create: {
    /** False: `reason` says why in words, or null when it is only a missing permission. */
    allowed: boolean;
    reason: string | null;
    source:
      { kind: 'QUOTATION'; number: string; version: number } | { kind: 'DEAL' };
    billingInterval: BillingInterval;
    currency: string;
    first: { available: boolean; reason: string | null };
    later: {
      available: boolean;
      reason: string | null;
      suggestedStart: string | null;
    };
    /** Company day the first payment arrived, shown as a fact in the dialog. */
    firstPaidOn: string | null;
  };
};

/** One online payment attempt of a proforma, or of the quotation before feature 20. */
export type DocumentPayment = QuotationPayment;

export type ProformaSendOptions = {
  mailConfigured: boolean;
  contacts: {
    id: string;
    name: string;
    email: string;
    isPrimary: boolean;
    isBillingContact: boolean;
  }[];
  defaultContactIds: string[];
  canLink: boolean;
  /** OFF also when this amount or currency can't be taken online. */
  onlinePayment: GatewayMode;
  allowPayment: boolean;
  subject: string;
  message: string;
  senderEmail: string;
};

export type ProformaSettings = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: 'YEAR' | 'MONTH' | 'NEVER';
  dueDays: number;
  emailSubject: string;
  emailMessage: string;
  /** The counter value the next proforma gets in the current period. */
  nextSequence: number;
  /** "PI-2026-0004", preview only (the settings prefix). */
  nextNumber: string;
  updatedAt: string | null;
};

/** The PDF of a proforma, ready to stream. */
export type ProformaPdf = { content: Buffer; filename: string };

export type { QuotationTotalsView };
