import { renderDocumentHtml } from '../document-html/render-document';
import type { DocumentImages } from '../document-html/types';
import { buildProformaDocument, NOT_A_TAX_INVOICE } from './proforma-document';
import type { ProformaContent } from './proforma-content';

const money = (value: string): { toFixed(places: number): string } => ({
  toFixed: () => value,
});

const BANK = {
  accountName: 'Vista <b>Accounts</b>',
  bankName: 'Bank & Co',
  iban: 'AE070331234567890123456',
  accountNumber: '0331234567890',
  branch: 'Dubai <Main>',
  swift: null,
};

const images: DocumentImages = {
  logo: null,
  cover: null,
  watermark: null,
  clientLogos: null,
  footerStrip: null,
  qrCode: null,
};

function build(frozen: ProformaContent | null): string {
  const live = {
    seller: {
      legalName: 'Vista',
      addressLines: ['Dubai'],
      trn: null,
      phone: null,
      additionalPhones: [],
      email: null,
      website: null,
    },
    client: {
      name: 'Client',
      addressLines: [],
      city: null,
      country: null,
      trn: null,
    },
    bank: BANK,
    look: {
      theme: {
        primaryColor: '#112233',
        accentColor: '#445566',
        pricingStyle: 'SIMPLE' as const,
      },
      images: { watermark: null, footerStrip: null, qrCode: null },
    },
    today: '2027-01-05',
  };
  const view = buildProformaDocument({
    source: {
      number: 'PI-2027-0001',
      purpose: 'FIRST_PAYMENT',
      periodStart: null,
      periodEnd: null,
      currency: 'AED',
      billingInterval: 'MONTHLY',
      dueOn: '2027-01-12',
      attentionName: null,
      note: '<script>alert(1)</script>',
      vatRate: money('5.00'),
      subtotal: money('100.00'),
      discountTotal: money('0.00'),
      vatAmount: money('5.00'),
      total: money('105.00'),
      quotationReference: null,
      items: [
        {
          name: 'Bookkeeping',
          description: null,
          includes: null,
          quantity: money('1.00'),
          unitPrice: money('100.00'),
          vatMode: 'ADDED',
          discount: money('0.00'),
          netAmount: money('100.00'),
          vatAmount: money('5.00'),
          totalAmount: money('105.00'),
        },
      ],
    },
    frozen,
    live,
    images,
  });
  return renderDocumentHtml(view);
}

describe('proforma document', () => {
  const html = build(null);

  it('has its own title and the not-a-tax-invoice notice', () => {
    expect(html).toContain('Proforma invoice');
    expect(html).toContain(NOT_A_TAX_INVOICE);
  });

  it('never calls itself a tax invoice elsewhere', () => {
    const without = html.split(NOT_A_TAX_INVOICE).join('');
    expect(without.toLowerCase()).not.toContain('tax invoice');
  });

  it('has no signature slot', () => {
    expect(html).not.toContain('data-slot="signature"');
  });

  it('escapes the bank fields and the note', () => {
    expect(html).not.toContain('<b>Accounts</b>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('Bank &amp; Co');
    expect(html).toContain('Dubai &lt;Main&gt;');
    expect(html).toContain('0331234567890');
  });

  it('marks a draft', () => {
    expect(html).toContain('DRAFT');
  });
});
