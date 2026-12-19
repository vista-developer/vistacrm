/**
 * Builds the `SalesDocument` of a quotation for the PDF renderer (plan 19,
 * 5.1). Pure: the service loads the row, the company profile and the logo.
 */
import { currencyDecimals } from '../settings/currencies';
import type { CompanyProfile } from '../settings/company-profile';
import type { SalesDocument } from '../pdf/pdf.types';
import type { BillingInterval, VatMode } from '../generated/prisma/client';
import { sameVatMode } from './quotation-totals';

type Money = { toFixed(places: number): string };

/** The part of a loaded quotation the document needs. */
export type DocumentSource = {
  number: string;
  version: number;
  currency: string;
  billingInterval: BillingInterval;
  validUntil: string;
  attentionName: string | null;
  terms: string | null;
  vatRate: Money;
  subtotal: Money;
  discountTotal: Money;
  vatAmount: Money;
  total: Money;
  items: {
    name: string;
    description: string | null;
    includes: { name: string; included: boolean; note: string | null }[] | null;
    quantity: Money;
    unitPrice: Money;
    vatMode: VatMode;
    discount: Money;
    netAmount: Money;
    vatAmount: Money;
    totalAmount: Money;
  }[];
};

export function buildQuotationDocument(input: {
  source: DocumentSource;
  profile: CompanyProfile;
  logo: Buffer | null;
  clientName: string;
  /** YYYY-MM-DD, company calendar. */
  issuedOn: string;
  draft: boolean;
}): SalesDocument {
  const { source, profile } = input;
  const places = currencyDecimals(source.currency) ?? 2;
  const fixed = (value: Money): string => value.toFixed(places);
  return {
    label: 'QUOTATION',
    number: source.number,
    version: source.version,
    issuedOn: input.issuedOn,
    validUntil: source.validUntil,
    draft: input.draft,
    currency: source.currency,
    billingInterval: source.billingInterval,
    seller: { ...profile },
    logo: input.logo,
    client: { name: input.clientName, attention: source.attentionName },
    lines: source.items.map((item) => ({
      name: item.name,
      description: item.description,
      includes: item.includes,
      quantity: item.quantity.toFixed(2),
      unitPrice: fixed(item.unitPrice),
      vatMode: item.vatMode,
      discount: fixed(item.discount),
      net: fixed(item.netAmount),
      vat: fixed(item.vatAmount),
      total: fixed(item.totalAmount),
    })),
    totals: {
      vatRate: source.vatRate.toFixed(2),
      subtotal: fixed(source.subtotal),
      discountTotal: sameVatMode(source.items)
        ? fixed(source.discountTotal)
        : null,
      vatAmount: fixed(source.vatAmount),
      total: fixed(source.total),
    },
    terms: source.terms,
  };
}
