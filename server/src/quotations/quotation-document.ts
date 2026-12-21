/**
 * Builds the `DocumentView` of a quotation for the HTML renderer (plan 19a,
 * 5.5). Pure: the service loads the row, the company profile and the account.
 * A draft shows today's seller and client details; once the send has frozen
 * the content, the frozen copy is what prints.
 */
import type { QuotationContent } from '../document-html/content';
import type { DocumentImages, DocumentView } from '../document-html/types';
import type { BillingInterval, VatMode } from '../generated/prisma/client';
import type { CompanyProfile } from '../settings/company-profile';
import { currencyDecimals } from '../settings/currencies';
import { sameVatMode } from '../sales-documents/quotation-totals';

type Money = { toFixed(places: number): string };

/** The part of a loaded quotation the document needs. */
export type DocumentSource = {
  number: string;
  version: number;
  currency: string;
  billingInterval: BillingInterval;
  validUntil: string;
  attentionName: string | null;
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
  content: QuotationContent;
  /** Today's company profile; used while the content is not frozen. */
  profile: CompanyProfile;
  /** Today's account facts; used while the content is not frozen. */
  client: { name: string; city: string | null; country: string | null };
  /** YYYY-MM-DD, company today; used while the content is not frozen. */
  today: string;
  images: DocumentImages;
  draft: boolean;
}): DocumentView {
  const { source, content } = input;
  const places = currencyDecimals(source.currency) ?? 2;
  const fixed = (value: Money): string => value.toFixed(places);
  // A draft download always shows today's details; only the send render reads the frozen copy.
  const frozen = input.draft ? null : content.frozen;
  const seller = frozen === null ? input.profile : frozen.seller;
  const client = frozen === null ? input.client : frozen.client;
  return {
    label: 'QUOTATION',
    number: source.number,
    version: source.version,
    issuedOn: frozen === null ? input.today : frozen.issuedOn,
    validUntil: source.validUntil,
    watermark: input.draft ? 'DRAFT' : null,
    currency: source.currency,
    billingInterval: source.billingInterval,
    seller: { ...seller, addressLines: [...seller.addressLines] },
    client: {
      name: client.name,
      attention: source.attentionName,
      city: client.city,
      country: client.country,
    },
    theme: {
      primaryColor: content.template.primaryColor,
      accentColor: content.template.accentColor,
      pricingStyle: content.template.pricingStyle,
    },
    cover: content.template.cover,
    fields: content.fields,
    images: input.images,
    sections: content.sections,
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
  };
}
