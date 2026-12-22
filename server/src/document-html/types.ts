/**
 * What the HTML renderer needs to print a sales document (plan 19a, 5.1). Built
 * by the document's own module (quotations now, proformas in feature 20); the
 * renderer reads no database, storage or setting, and does no arithmetic:
 * money is strings with the currency's decimals, worked out on the server.
 */
import type { BillingInterval, VatMode } from '../generated/prisma/client';
import type {
  CoverLabels,
  PackageSnapshot,
  PricingStyle,
  TemplateSection,
} from './content';

export type SalesDocumentLine = {
  name: string;
  description: string | null;
  includes: { name: string; included: boolean; note: string | null }[] | null;
  quantity: string;
  unitPrice: string;
  vatMode: VatMode;
  discount: string;
  net: string;
  vat: string;
  total: string;
};

export type SalesDocumentTotals = {
  /** Percent, "5.00". */
  vatRate: string;
  subtotal: string;
  /** Null when the lines mix VAT options (the figure would mix bases). */
  discountTotal: string | null;
  vatAmount: string;
  total: string;
};

/** Brand image ids by place on the page; null leaves the place empty. */
export type DocumentImages = {
  logo: string | null;
  cover: string | null;
  watermark: string | null;
  clientLogos: string | null;
  footerStrip: string | null;
  qrCode: string | null;
};

export type DocumentSeller = {
  legalName: string;
  addressLines: string[];
  trn: string | null;
  /** E.164. */
  phone: string | null;
  /** E.164, printed after `phone`. */
  additionalPhones: string[];
  email: string | null;
  website: string | null;
};

export type DocumentSection = TemplateSection & {
  packages?: PackageSnapshot[];
};

/** The heading of a proforma (plan 20, 5.6). Absent for quotations. */
export type DocumentHeading = {
  title: string;
  /** "This is not a tax invoice". */
  notice: string;
  facts: { label: string; value: string }[];
  billTo: {
    name: string;
    attention: string | null;
    addressLines: string[];
    trn: string | null;
  };
};

/** The "how to pay" block of a proforma. Absent for quotations. */
export type DocumentPayment = {
  bank: {
    accountName: string;
    bankName: string;
    iban: string;
    accountNumber: string | null;
    branch: string | null;
    swift: string | null;
  } | null;
  /** The document number the client quotes. */
  reference: string;
  note: string | null;
};

export type DocumentView = {
  /** "QUOTATION"; feature 20 passes its own. */
  label: string;
  /** "VAT/2026/12/203". */
  number: string;
  version: number;
  /** YYYY-MM-DD. */
  issuedOn: string;
  /** YYYY-MM-DD, or null for a document with no validity. */
  validUntil: string | null;
  /** Large diagonal text on every page. */
  watermark: 'DRAFT' | 'PREVIEW' | null;
  currency: string;
  billingInterval: BillingInterval;
  seller: DocumentSeller;
  client: {
    name: string;
    attention: string | null;
    city: string | null;
    /** ISO 3166-1 alpha-2 (or any text); printed as a country name when it is a code. */
    country: string | null;
  };
  theme: {
    primaryColor: string;
    accentColor: string;
    pricingStyle: PricingStyle;
  };
  cover: CoverLabels;
  fields: { serviceTitle: string | null; contractPeriod: string | null };
  images: DocumentImages;
  sections: DocumentSection[];
  lines: SalesDocumentLine[];
  totals: SalesDocumentTotals;
  /** Proformas only (plan 20, 5.6); quotations leave all three out. */
  heading?: DocumentHeading;
  payment?: DocumentPayment;
  /** False: no trailing signature slot. */
  signature?: false;
};
