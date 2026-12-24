/** Mirrored in client/src/types/index.ts (plan 22, 4.3). */
import type {
  BillingInterval,
  BillingCycleStatus as CycleStatus,
  PaymentMethod,
  PaymentSource,
} from '../generated/prisma/client';
import type { AutoProformaViewData } from '../proformas/auto-proforma-rules';
import type { ProformaState } from '../proformas/proforma-status';
import type { ClientEmailRow } from './client-email-rows';
import type { EngagementStatus } from './engagements.types';

export type { ClientEmailRow, CycleStatus, PaymentMethod, PaymentSource };

export type BillingCycleRow = {
  id: string;
  sequence: number;
  periodStart: string;
  /** Null: one-time work. */
  periodEnd: string | null;
  dueDate: string;
  /** UNPAID or PARTIAL, and the due day is before company today. */
  overdue: boolean;
  currency: string;
  amount: string;
  paidAmount: string;
  outstanding: string;
  status: CycleStatus;
  billingInterval: BillingInterval;
  client: { id: string; name: string };
  deal: {
    id: string;
    title: string;
    owner: { id: string; name: string };
  };
  engagement: { id: string; status: EngagementStatus };
  /** The id is null for a reader without PROFORMAS view over the deal. */
  proforma: { id: string | null; number: string; state: ProformaState } | null;
  taxInvoices: { count: number; latestNumber: string | null };
};

export type ReceivablesSummary = {
  byCurrency: {
    currency: string;
    outstanding: string;
    overdue: string;
    dueNext30Days: string;
    periods: number;
    /** Open periods whose due date is before company today (plan 26 A2). */
    latePeriods: number;
  }[];
};

/** Money received in one currency (plan 26 A2.4.3). Strings, never added across currencies. */
export type MoneyCount = {
  currency: string;
  amount: string;
  payments: number;
};

/** One row of `GET /payments`: a live, non-test payment in the reader's scope. */
export type PaymentListRow = {
  id: string;
  paidOn: string;
  amount: string;
  currency: string;
  method: PaymentMethod;
  source: PaymentSource;
  client: { id: string; name: string | null };
  deal: { id: string; title: string; owner: { id: string; name: string } };
  /** Null while waiting for the setup. */
  billingCycleId: string | null;
  /** Only with PROFORMAS view over the deal. */
  proforma: { id: string; number: string } | null;
};

export type PersonRef = { id: string; name: string };

export type PaymentView = {
  id: string;
  source: PaymentSource;
  amount: string;
  currency: string;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  testMode: boolean;
  proforma: { id: string | null; number: string } | null;
  /** Null: recorded by the system. */
  recordedBy: PersonRef | null;
  hasProof: boolean;
  proofFileName: string | null;
  voided: { on: string; by: PersonRef; reason: string } | null;
  createdAt: string;
};

export type TaxInvoiceView = {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  currency: string;
  subtotal: string;
  vatAmount: string;
  total: string;
  /** The total differs from the period's amount: a note, never a block. */
  differsFromPeriod: boolean;
  fileName: string;
  size: number;
  uploadedBy: PersonRef;
  createdAt: string;
  sentAt: string | null;
  voided: { on: string; by: PersonRef; reason: string } | null;
};

export type BillingCycleDetail = BillingCycleRow & {
  netAmount: string;
  vatAmount: string;
  /** Newest first, removed ones included and marked. */
  payments: PaymentView[];
  /** Newest first, removed ones included and marked. */
  taxInvoiceList: TaxInvoiceView[];
  actions: {
    recordPayment: boolean;
    attachTaxInvoice: boolean;
    sendTaxInvoice: boolean;
    voidItems: boolean;
    createProforma: boolean;
  };
  /** The period has a payment, so its proforma no longer takes cards. */
  proformaBlocksCard: boolean;
  /** A live proforma asks other figures than this period and is not joined. */
  proformaDiffers: { number: string } | null;
  /** What the client was sent and what is planned, newest first, at most 20 (plan 23, 4.3). */
  clientEmails: ClientEmailRow[];
  /** The later-period job of this period, if the app made its proforma. */
  automaticProforma: AutoProformaViewData | null;
  /** The date reminders count from (YYYY-MM-DD): the later of the due date and the proforma's. */
  reminderDueDate: string;
};

export type WaitingPayment = {
  id: string;
  amount: string;
  currency: string;
  paidOn: string;
  source: PaymentSource;
  deal: { id: string; title: string };
  client: { id: string; name: string };
  proforma: { id: string | null; number: string } | null;
  reason: 'NOT_SET_UP' | 'DOES_NOT_FIT';
};

export type TaxInvoiceSendOptions = {
  contacts: {
    id: string;
    name: string;
    email: string | null;
    isBillingContact: boolean;
  }[];
  defaultContactIds: string[];
  subject: string;
  message: string;
  mailConfigured: boolean;
};

export type PaymentProofDownload = {
  stream: import('node:stream').Readable;
  contentType: string;
  size: number;
  disposition: string;
};

/** One row of `GET /tax-invoices`: a live tax invoice in the reader's scope (plan 26 B, BQ1). */
export type TaxInvoiceListRow = {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  currency: string;
  subtotal: string;
  vatAmount: string;
  total: string;
  client: { id: string; name: string | null };
  deal: {
    id: string;
    title: string;
    owner: { id: string; name: string; active: boolean };
  };
  billingCycleId: string;
};

/** `GET /tax-invoices/summary`: per currency, never added across currencies. */
export type TaxInvoiceSummaryLine = {
  currency: string;
  net: string;
  vat: string;
  total: string;
  invoices: number;
};
