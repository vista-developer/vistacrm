import type {
  BillingInterval,
  QuotationStatus,
  VatMode,
} from '../generated/prisma/client';
import type { QuotationActions } from './quotation-status';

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
};

export type QuotationDetail = QuotationListItem & {
  attentionName: string | null;
  terms: string | null;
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
  decisionNote: string | null;
  expiredAt: string | null;
  supersededAt: string | null;
  /** A send lease is active. */
  sending: boolean;
  /** For If-Match. */
  updatedAt: string;
  actions: QuotationActions;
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
  subject: string;
  message: string;
  senderEmail: string;
};

export type QuotationSettings = {
  prefix: string;
  validityDays: number;
  terms: string | null;
  emailSubject: string;
  emailMessage: string;
  /** "QT-2026-0004", preview only. */
  nextNumber: string;
  updatedAt: string | null;
};

/** The PDF of a quotation, ready to stream. */
export type QuotationPdf = {
  content: Buffer;
  filename: string;
};
