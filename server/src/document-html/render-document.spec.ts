import { randomUUID } from 'node:crypto';
import { brandImageIdsIn, PAY_NOW_SLOT, SIGNATURE_SLOT } from './assets';
import type { TemplateSection } from './content';
import { renderDocumentHtml, DOCUMENT_CSP } from './render-document';
import type { DocumentView } from './types';

const IMG = {
  logo: '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01',
  cover: '6c2a8d63-4e2f-4d1b-8b52-7a1e3c8f9b02',
  watermark: '7d3b9e74-5f30-4e2c-9c63-8b2f4d9aac03',
  clientLogos: '8e4cae85-6041-4f3d-8d74-9c305eabbd04',
  footerStrip: '9f5dbf96-7152-4044-9e85-ad416fbcce05',
  qrCode: 'a06ec0a7-8263-4155-af96-be527acddf06',
};

function section(
  kind: TemplateSection['kind'],
  extra: Partial<TemplateSection> = {},
) {
  return {
    id: randomUUID(),
    kind,
    enabled: true,
    title: null,
    newPage: false,
    blocks: [],
    packageIds: [],
    ...extra,
  };
}

function view(extra: Partial<DocumentView> = {}): DocumentView {
  return {
    label: 'QUOTATION',
    number: 'VAT/2026/12/204',
    version: 1,
    issuedOn: '2026-12-20',
    validUntil: '2027-01-19',
    watermark: null,
    currency: 'AED',
    billingInterval: 'MONTHLY',
    seller: {
      legalName: 'Vista Accounting LLC',
      addressLines: ['Office 1', 'Dubai'],
      trn: '100123456700003',
      phone: '+97141234567',
      additionalPhones: ['+971501234567'],
      email: 'info@vista.test',
      website: 'vista.test',
    },
    client: {
      name: 'Sample Trading LLC',
      attention: 'Sara',
      city: 'Dubai',
      country: 'AE',
    },
    theme: {
      primaryColor: '#1E9E4F',
      accentColor: '#0B3C5D',
      pricingStyle: 'SIMPLE',
    },
    cover: { submittedToLabel: 'Submitted to', serviceLabel: 'Service :-' },
    fields: { serviceTitle: 'Accounting', contractPeriod: '12 months' },
    images: {
      logo: null,
      cover: null,
      watermark: null,
      clientLogos: null,
      footerStrip: null,
      qrCode: null,
    },
    sections: [section('COVER'), section('PRICING')],
    lines: [
      {
        name: 'Bookkeeping',
        description: null,
        includes: null,
        quantity: '1.00',
        unitPrice: '2000.00',
        vatMode: 'ADDED',
        discount: '0.00',
        net: '2000.00',
        vat: '100.00',
        total: '2100.00',
      },
    ],
    totals: {
      vatRate: '5.00',
      subtotal: '2000.00',
      discountTotal: '0.00',
      vatAmount: '100.00',
      total: '2100.00',
    },
    ...extra,
  };
}

const count = (text: string, part: string): number =>
  text.split(part).length - 1;

describe('renderDocumentHtml: safety', () => {
  const hostile = '<script>alert(1)</script>"\'><img src=x onerror=alert(1)>';

  it('escapes every user-entered string, wherever it is printed', () => {
    const out = renderDocumentHtml(
      view({
        number: hostile,
        seller: {
          legalName: hostile,
          addressLines: [hostile],
          trn: hostile,
          phone: null,
          additionalPhones: [],
          email: hostile,
          website: hostile,
        },
        client: {
          name: hostile,
          attention: hostile,
          city: hostile,
          country: hostile,
        },
        fields: { serviceTitle: hostile, contractPeriod: hostile },
        cover: { submittedToLabel: hostile, serviceLabel: hostile },
        lines: [
          {
            name: hostile,
            description: hostile,
            includes: [{ name: hostile, included: true, note: hostile }],
            quantity: '1.00',
            unitPrice: '1.00',
            vatMode: 'ADDED',
            discount: '0.00',
            net: '1.00',
            vat: '0.05',
            total: '1.05',
          },
        ],
        sections: [
          section('COVER'),
          section('CUSTOM', {
            title: hostile,
            blocks: [
              { type: 'heading', level: 1, text: hostile },
              { type: 'paragraph', text: hostile },
              { type: 'bullets', items: [hostile] },
              { type: 'labelled', items: [{ label: hostile, text: hostile }] },
              {
                type: 'table',
                columns: [hostile],
                rows: [[hostile]],
                numbered: false,
              },
            ],
          }),
          section('PRICING'),
        ],
      }),
    );
    expect(out).not.toContain('<script>');
    expect(out).not.toContain('<img src=x');
    expect(out).not.toMatch(/onerror=alert\(1\)>/);
    expect(out).toContain('&lt;script&gt;');
  });

  it('has a strict CSP, no script, no remote URL and no event handler', () => {
    const out = renderDocumentHtml(
      view({ images: { ...IMG, logo: IMG.logo } }),
    );
    // The attribute is escaped; the browser reads it back as DOCUMENT_CSP.
    expect(out).toContain(`content="${DOCUMENT_CSP.replace(/'/g, '&#39;')}"`);
    expect(DOCUMENT_CSP).toContain("default-src 'none'");
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toMatch(/\son[a-z]+\s*=/i);
    expect(out).not.toMatch(/(?:src|href)\s*=\s*"https?:/i);
    expect(out).not.toMatch(/url\(\s*['"]?https?:/i);
    expect(out).not.toMatch(/@import/i);
  });

  it('refuses a colour that is not #RRGGBB, since it is written into CSS', () => {
    expect(() =>
      renderDocumentHtml(
        view({
          theme: {
            primaryColor: 'red;}</style><script>',
            accentColor: '#0B3C5D',
            pricingStyle: 'SIMPLE',
          },
        }),
      ),
    ).toThrow();
    expect(() =>
      renderDocumentHtml(
        view({
          theme: {
            primaryColor: '#1E9E4F',
            accentColor: '#abc',
            pricingStyle: 'SIMPLE',
          },
        }),
      ),
    ).toThrow();
  });

  it('cannot be tricked into a slot or an asset token by typed text', () => {
    const out = renderDocumentHtml(
      view({
        sections: [
          section('COVER'),
          section('INTRO', {
            blocks: [
              {
                type: 'paragraph',
                text: `${SIGNATURE_SLOT} asset:brand-image/${IMG.logo}`,
              },
            ],
          }),
          section('PRICING'),
        ],
      }),
    );
    expect(count(out, SIGNATURE_SLOT)).toBe(1);
    expect(brandImageIdsIn(out)).toEqual([]);
  });
});

describe('renderDocumentHtml: asset tokens and slots', () => {
  it('refers to images by token only, never by URL or data', () => {
    const out = renderDocumentHtml(view({ images: IMG }));
    expect(brandImageIdsIn(out).sort()).toEqual(
      [IMG.logo, IMG.cover, IMG.watermark, IMG.footerStrip, IMG.qrCode].sort(),
    );
    expect(out).not.toContain('data:image');
    expect(out).toContain('asset:font/noto-sans-regular');
  });

  it('prints the cover image only on the cover and the client logos only in their section', () => {
    const withCover = renderDocumentHtml(view({ images: { ...IMG } }));
    expect(withCover).not.toContain(`asset:brand-image/${IMG.clientLogos}`);
    const clients = renderDocumentHtml(
      view({
        images: IMG,
        sections: [section('COVER'), section('CLIENTS'), section('PRICING')],
      }),
    );
    expect(clients).toContain(`asset:brand-image/${IMG.clientLogos}`);
  });

  it('has exactly one signature slot and one pay-now slot, empty', () => {
    const out = renderDocumentHtml(view());
    expect(count(out, SIGNATURE_SLOT)).toBe(1);
    expect(count(out, PAY_NOW_SLOT)).toBe(1);
  });

  it('puts the signature slot in the Acceptance section when there is one, once', () => {
    const out = renderDocumentHtml(
      view({
        sections: [
          section('COVER'),
          section('PRICING'),
          section('SIGNATURE', { title: 'Acceptance' }),
        ],
      }),
    );
    expect(count(out, SIGNATURE_SLOT)).toBe(1);
    expect(out.indexOf(SIGNATURE_SLOT)).toBeGreaterThan(
      out.indexOf('Acceptance'),
    );
  });

  it('still has the signature slot, at the end, when Acceptance is switched off', () => {
    const out = renderDocumentHtml(
      view({
        sections: [
          section('COVER'),
          section('PRICING'),
          section('SIGNATURE', { enabled: false }),
        ],
      }),
    );
    expect(count(out, SIGNATURE_SLOT)).toBe(1);
  });

  it('puts the pay-now slot after the totals', () => {
    const out = renderDocumentHtml(view());
    expect(out.indexOf(PAY_NOW_SLOT)).toBeGreaterThan(
      out.indexOf('Total amount'),
    );
  });

  it('leaves the images out of the HTML when they are not set', () => {
    const out = renderDocumentHtml(view());
    expect(brandImageIdsIn(out)).toEqual([]);
  });
});

describe('renderDocumentHtml: content', () => {
  it('skips disabled sections and prints enabled ones in order, with default titles', () => {
    const out = renderDocumentHtml(
      view({
        sections: [
          section('COVER'),
          section('ABOUT', {
            enabled: false,
            blocks: [{ type: 'paragraph', text: 'HIDDEN-ABOUT' }],
          }),
          section('SCOPE', {
            blocks: [{ type: 'paragraph', text: 'SCOPE-TEXT' }],
          }),
          section('PRICING'),
          section('TERMS', {
            title: '',
            blocks: [{ type: 'paragraph', text: 'TERMS-TEXT' }],
          }),
        ],
      }),
    );
    expect(out).not.toContain('HIDDEN-ABOUT');
    expect(out.indexOf('SCOPE-TEXT')).toBeLessThan(
      out.indexOf('Costing and Structure'),
    );
    expect(out.indexOf('Costing and Structure')).toBeLessThan(
      out.indexOf('TERMS-TEXT'),
    );
    expect(out).toContain('Scope of Services');
    // title "" means no heading.
    expect(out).not.toContain('Proposed Terms and Conditions');
  });

  it('fills placeholders from the document', () => {
    const out = renderDocumentHtml(
      view({
        sections: [
          section('COVER'),
          section('INTRO', {
            blocks: [
              {
                type: 'paragraph',
                text: 'Dear {attention} of {client}: {service}, {contractPeriod}, {number}, {company}',
              },
            ],
          }),
          section('PRICING'),
        ],
      }),
    );
    expect(out).toContain(
      'Dear Sara of Sample Trading LLC: Accounting, 12 months, VAT/2026/12/204, Vista Accounting LLC',
    );
  });

  it('shows the cover with the client, reference and service, and no cover when off', () => {
    const withCover = renderDocumentHtml(view());
    expect(withCover).toContain('Submitted to');
    expect(withCover).toContain('Sample Trading LLC');
    expect(withCover).toContain('VAT/2026/12/204');
    expect(withCover).toContain('United Arab Emirates');
    const without = renderDocumentHtml(
      view({
        sections: [section('COVER', { enabled: false }), section('PRICING')],
      }),
    );
    expect(without).not.toContain('Submitted to');
  });

  it('marks a draft with DRAFT, a preview with PREVIEW, and a sent document with neither', () => {
    expect(renderDocumentHtml(view({ watermark: 'DRAFT' }))).toContain('DRAFT');
    expect(renderDocumentHtml(view({ watermark: 'PREVIEW' }))).toContain(
      'PREVIEW',
    );
    const plain = renderDocumentHtml(view());
    expect(plain).not.toContain('>DRAFT<');
    expect(plain).not.toContain('>PREVIEW<');
  });

  it('prints the simple and the detailed pricing tables', () => {
    const simple = renderDocumentHtml(view());
    expect(simple).toContain('Amount (AED)');
    expect(simple).not.toContain('>VAT<');
    const detailed = renderDocumentHtml(
      view({
        theme: {
          primaryColor: '#1E9E4F',
          accentColor: '#0B3C5D',
          pricingStyle: 'DETAILED',
        },
      }),
    );
    expect(detailed).toContain('Discount');
    expect(detailed).toContain('Net');
    expect(detailed).toContain('2,100.00');
  });

  it('prints totals as given, with the VAT rate and the period note', () => {
    const out = renderDocumentHtml(view());
    expect(out).toContain('Gross total');
    expect(out).toContain('AED 2,000.00');
    expect(out).toContain('VAT 5%');
    expect(out).toContain('AED 100.00');
    expect(out).toContain('Total amount');
    expect(out).toContain('AED 2,100.00');
    expect(out).toContain('All prices are per month');
  });

  it('shows the discount row only when there is a discount over one VAT option', () => {
    const none = renderDocumentHtml(view());
    expect(none).not.toContain('Discount (included above)');
    const some = renderDocumentHtml(
      view({
        totals: {
          vatRate: '5.00',
          subtotal: '2000.00',
          discountTotal: '100.00',
          vatAmount: '95.00',
          total: '1995.00',
        },
      }),
    );
    expect(some).toContain('Discount (included above)');
    const mixed = renderDocumentHtml(
      view({
        totals: {
          vatRate: '5.00',
          subtotal: '2000.00',
          discountTotal: null,
          vatAmount: '95.00',
          total: '1995.00',
        },
      }),
    );
    expect(mixed).not.toContain('Discount (included above)');
  });

  it('prints the packages of a packages section with price and lines', () => {
    const packages = section('PACKAGES', {
      title: 'Plans',
    }) as TemplateSection & { packages: unknown[] };
    packages.packages = [
      {
        id: randomUUID(),
        name: 'Starter',
        tagline: 'For small firms',
        lines: [
          { name: 'Bookkeeping', included: true, note: null },
          { name: 'Audit', included: false, note: 'extra' },
        ],
        price: 'AED 1,200.00',
      },
    ];
    const out = renderDocumentHtml(
      view({ sections: [section('COVER'), packages, section('PRICING')] }),
    );
    expect(out).toContain('Starter');
    expect(out).toContain('AED 1,200.00');
    expect(out).toContain('Audit (extra)');
  });

  it('prints the seller details in the footer: phones, email, website, address', () => {
    const out = renderDocumentHtml(view());
    expect(out).toContain('+971 41234567');
    expect(out).toContain('info@vista.test');
    expect(out).toContain('Office 1<br>Dubai');
  });

  it('is deterministic: the same view gives the same HTML', () => {
    const v = view();
    expect(renderDocumentHtml(v)).toBe(renderDocumentHtml(v));
  });
});
