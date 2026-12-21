/**
 * Builds the `DocumentView` of a proforma for the HTML renderer (plan 20,
 * 5.6). Pure: the service loads the row, the profile, the bank details and
 * the account. A draft shows today's details and a DRAFT mark; a sent one
 * prints the frozen copy. The look is the quotation's, without its cover.
 */
import { countryName } from '../document-html/frame';
import { longDate } from '../document-html/format';
import type {
  DocumentImages,
  DocumentSeller,
  DocumentView,
} from '../document-html/types';
import type { BillingInterval, VatMode } from '../generated/prisma/client';
import { sameVatMode } from '../sales-documents/quotation-totals';
import { currencyDecimals } from '../settings/currencies';
import type { DocumentLook } from '../sales-documents/document-look';
import type { ProformaContent } from './proforma-content';
import { periodText } from './proforma-period';

/** The one place "Tax invoice" may appear in a proforma. */
export const NOT_A_TAX_INVOICE = 'This is not a tax invoice';

type Money = { toFixed(places: number): string };

/** The part of a loaded proforma the document needs. */
export type ProformaDocumentSource = {
  number: string;
  purpose: 'FIRST_PAYMENT' | 'LATER_PERIOD';
  /** YYYY-MM-DD. */
  periodStart: string | null;
  periodEnd: string | null;
  currency: string;
  billingInterval: BillingInterval;
  /** YYYY-MM-DD. */
  dueOn: string;
  attentionName: string | null;
  note: string | null;
  vatRate: Money;
  subtotal: Money;
  discountTotal: Money;
  vatAmount: Money;
  total: Money;
  /** "QT-2026-0001 v1" for a proforma made from a quotation. */
  quotationReference: string | null;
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

/** What a draft reads fresh each time. */
export type ProformaLiveDetails = {
  seller: DocumentSeller;
  client: ProformaContent['client'];
  bank: ProformaContent['bank'];
  look: DocumentLook;
  /** YYYY-MM-DD, company today. */
  today: string;
};

/** Address lines of an account, for the frozen client block. */
export function clientAddressLines(account: {
  addressLine1: string | null;
  addressLine2: string | null;
  region: string | null;
  postalCode: string | null;
}): string[] {
  const last = [account.region, account.postalCode]
    .filter((part): part is string => part !== null && part !== '')
    .join(' ');
  return [account.addressLine1, account.addressLine2, last]
    .filter((line): line is string => line !== null && line !== '')
    .slice(0, 10);
}

export function buildProformaDocument(input: {
  source: ProformaDocumentSource;
  /** The frozen copy of a sent proforma; null for a draft. */
  frozen: ProformaContent | null;
  live: ProformaLiveDetails;
  images: DocumentImages;
}): DocumentView {
  const { source } = input;
  const places = currencyDecimals(source.currency) ?? 2;
  const fixed = (value: Money): string => value.toFixed(places);
  const draft = input.frozen === null;
  const theme =
    input.frozen === null ? input.live.look.theme : input.frozen.theme;
  const seller =
    input.frozen === null ? input.live.seller : input.frozen.seller;
  const client =
    input.frozen === null ? input.live.client : input.frozen.client;
  const bank = input.frozen === null ? input.live.bank : input.frozen.bank;
  const issuedOn =
    input.frozen === null ? input.live.today : input.frozen.issuedOn;

  const period = periodText({
    purpose: source.purpose,
    billingInterval: source.billingInterval,
    periodStart: source.periodStart,
    periodEnd: source.periodEnd,
  });
  const place = [
    client.city,
    client.country === null ? null : countryName(client.country),
  ]
    .filter((part): part is string => part !== null && part !== '')
    .join(', ');
  const facts: { label: string; value: string }[] = [
    { label: 'Number', value: source.number },
    { label: 'Date', value: longDate(issuedOn) },
    { label: 'Due date', value: longDate(source.dueOn) },
    ...(period === null ? [] : [{ label: 'For', value: period }]),
    ...(source.quotationReference === null
      ? []
      : [{ label: 'Quotation', value: source.quotationReference }]),
    ...(seller.trn === null ? [] : [{ label: 'Our TRN', value: seller.trn }]),
  ];
  return {
    label: 'PROFORMA INVOICE',
    number: source.number,
    version: 1,
    issuedOn,
    validUntil: null,
    watermark: draft ? 'DRAFT' : null,
    currency: source.currency,
    billingInterval: source.billingInterval,
    seller: { ...seller, addressLines: [...seller.addressLines] },
    client: {
      name: client.name,
      attention: source.attentionName,
      city: client.city,
      country: client.country,
    },
    theme: { ...theme },
    cover: { submittedToLabel: '', serviceLabel: '' },
    fields: { serviceTitle: null, contractPeriod: null },
    images: input.images,
    sections: [
      {
        id: 'pricing',
        kind: 'PRICING',
        enabled: true,
        title: '',
        newPage: false,
        blocks: [],
        packageIds: [],
      },
    ],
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
    heading: {
      title: 'Proforma invoice',
      notice: NOT_A_TAX_INVOICE,
      facts,
      billTo: {
        name: client.name,
        attention: source.attentionName,
        addressLines: [
          ...client.addressLines,
          ...(place === '' ? [] : [place]),
        ],
        trn: client.trn,
      },
    },
    payment: { bank, reference: source.number, note: source.note },
    signature: false,
  };
}
