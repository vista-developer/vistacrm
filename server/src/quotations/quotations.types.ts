import type {
  BillingInterval,
  QuotationStatus,
  VatMode,
} from '../generated/prisma/client';
import type { TemplateBlock, SectionKind } from '../document-html/content';
import type { QuotationActions } from './quotation-status';
import type { PaymentBadge } from '../online-payments/payment-views';
import type { FirstPaymentStaffView } from '../sales-documents/first-proforma.registry';

export type { Paginated } from '../common/types/paginated';
export type { BillingInterval, QuotationStatus, VatMode };

/** Mirrored in client/src/types/index.ts (plan 19, 4.3). */
export type QuotationLineTotals = {
  net: string;
  vat: string;
  total: string;
  /** quantity x unitPrice. */
  gross: string;
};

export type QuotationTotalsView = {
  vatRate: string;
  lines: QuotationLineTotals[];
  subtotal: string;
  discountTotal: string;
  vatAmount: string;
  total: string;
};

export type QuotationLine = {
  id: string;
  kind: 'SERVICE' | 'PACKAGE' | 'CUSTOM';
  catalogId: string | null;
  /** The linked item is archived now (display only). */
  catalogArchived: boolean;
  name: string;
  description: string | null;
  includes: { name: string; included: boolean; note: string | null }[] | null;
  quantity: string;
  unitPrice: string;
  vatMode: VatMode;
  discount: string;
  totals: QuotationLineTotals;
};

export type QuotationDealRef = {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  accountId: string;
  accountName: string;
  archived: boolean;
  /** The reader may open the deal (DEALS view and scope). */
  canOpen: boolean;
};

export type QuotationListItem = {
  id: string;
  number: string;
  version: number;
  status: QuotationStatus;
  deal: QuotationDealRef;
  currency: string;
  billingInterval: BillingInterval;
  total: string;
  /** YYYY-MM-DD. */
  validUntil: string;
  sentAt: string | null;
  createdAt: string;
  isLatest: boolean;
  /** Paid or confirming, in the current mode; test payments carry `testMode`. */
  payment: PaymentBadge | null;
};

/** The editable face of a quotation's template copy (plan 19a, 4.3). */
export type QuotationDocument = {
  template: { id: string | null; name: string; archived: boolean };
  serviceTitle: string | null;
  contractPeriod: string | null;
  /** The section exists and is switched on. */
  editable: { intro: boolean; scope: boolean; terms: boolean };
  intro: TemplateBlock[] | null;
  scope: TemplateBlock[] | null;
  terms: TemplateBlock[] | null;
  sections: { kind: SectionKind; title: string; enabled: boolean }[];
};

/** The online link and signature of a version (plan 19b, 4.5), mirrored in client/src/types/index.ts. */
export type QuotationOnline = {
  /** The version has a stored document and is SENT or ACCEPTED. */
  available: boolean;
  link: {
    /** Null without QUOTATIONS send. */
    url: string | null;
    createdAt: string;
    firstOpenedAt: string | null;
  } | null;
  signature: {
    name: string;
    jobTitle: string | null;
    signedAt: string;
    ipAddress: string | null;
  } | null;
  signedFile: {
    fileName: string;
    uploadedBy: { id: string; name: string };
    uploadedAt: string;
  } | null;
  /** Payments taken through the quotation before payment moved to proformas. Newest first; usually empty. */
  payments: QuotationPayment[];
};

/** One online payment attempt (plan 19b, 4.5), mirrored in client/src/types/index.ts. */
export type QuotationPayment = {
  id: string;
  status: 'OPEN' | 'PROCESSING' | 'PAID' | 'FAILED' | 'EXPIRED';
  testMode: boolean;
  amount: string;
  currency: string;
  receivedAmount: string | null;
  receivedCurrency: string | null;
  issue: 'AMOUNT_MISMATCH' | 'DUPLICATE' | 'DEAL_CLOSED' | null;
  /** The provider's payment reference, for finding it in their dashboard. */
  reference: string | null;
  createdAt: string;
  paidAt: string | null;
};

export type QuotationDetail = QuotationListItem & {
  attentionName: string | null;
  /** Set only on versions sent before plan 19a; newer ones use document.terms. */
  terms: string | null;
  /** Null only for versions sent before plan 19a. */
  document: QuotationDocument | null;
  vatRate: string;
  subtotal: string;
  discountTotal: string;
  vatAmount: string;
  items: QuotationLine[];
  revisedFromId: string | null;
  createdBy: { id: string; name: string };
  sentBy: { id: string; name: string } | null;
  sentByEmail: boolean | null;
  decidedAt: string | null;
  decidedBy: { id: string; name: string } | null;
  /** Who decided: a signed-in person, or the client on the public page. */
  decidedVia: 'STAFF' | 'ONLINE' | null;
  online: QuotationOnline;
  decisionNote: string | null;
  expiredAt: string | null;
  supersededAt: string | null;
  /** A send lease is active. */
  sending: boolean;
  /** For If-Match. */
  updatedAt: string;
  actions: QuotationActions;
  /** Only while ACCEPTED, else null (plan 20, 4.6). */
  firstPayment: FirstPaymentStaffView | null;
};

export type DealQuotations = {
  /** Every version, newest first. */
  items: QuotationListItem[];
  /** QUOTATIONS create, deal open and not archived, no version yet. */
  canCreate: boolean;
};

export type QuotationSendOptions = {
  mailConfigured: boolean;
  contacts: {
    id: string;
    name: string;
    email: string;
    isPrimary: boolean;
    isBillingContact: boolean;
  }[];
  defaultContactIds: string[];
  /** The reader may put the online link in the email, and the version can have one. */
  canLink: boolean;
  subject: string;
  message: string;
  senderEmail: string;
};

export type QuotationSettings = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: 'YEAR' | 'MONTH' | 'NEVER';
  validityDays: number;
  emailSubject: string;
  emailMessage: string;
  /** The counter value the next quotation gets in the current period. */
  nextSequence: number;
  /** "QT-2026-0004", preview only (the settings prefix). */
  nextNumber: string;
  updatedAt: string | null;
};

/** The PDF of a quotation, ready to stream. */
export type QuotationPdf = {
  content: Buffer;
  filename: string;
};

/** What the dashboard reads of the quotations list (plan 26); latest versions only. */
export type QuotationDashboardCounts = {
  /** `status=SENT`. */
  awaitingAnswer: number;
  /** `expiring=7`. */
  expiringNext7Days: number;
};
