import type { BillingInterval, VatMode } from '../generated/prisma/client';

/**
 * Everything a sales document (quotation now, proforma in feature 20) needs
 * on paper. Built by the document's own module; the renderer reads no
 * database, storage or setting. Money is strings with the currency's
 * decimals, already worked out on the server.
 */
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

export type SalesDocument = {
  /** "QUOTATION"; feature 20 passes its own label. */
  label: string;
  /** "QT-2026-0001". */
  number: string;
  version: number;
  /** YYYY-MM-DD. */
  issuedOn: string;
  /** YYYY-MM-DD, or null for a document with no validity. */
  validUntil: string | null;
  /** Prints a DRAFT mark on every page. */
  draft: boolean;
  currency: string;
  billingInterval: BillingInterval;
  seller: {
    legalName: string;
    addressLines: string[];
    trn: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
  };
  /** PNG or JPEG bytes, or null. A logo that cannot be drawn is left out. */
  logo: Buffer | null;
  client: { name: string; attention: string | null };
  lines: SalesDocumentLine[];
  totals: {
    /** Percent, "5.00". */
    vatRate: string;
    subtotal: string;
    /** Null when the lines mix VAT options (the total would mix figures). */
    discountTotal: string | null;
    vatAmount: string;
    total: string;
  };
  terms: string | null;
};

export type RenderOptions = {
  /** Tests turn compression off to read the page content. */
  compress?: boolean;
};
