import { PdfService } from '../pdf/pdf.service';

// Every font file is "missing" in this spec (the real loader is tested by the render specs).
jest.mock('./fonts', () => ({
  ...jest.requireActual<typeof import('./fonts')>('./fonts'),
  fontDataUri: () => null,
}));
import { inlineAssets } from './assets';
import { FONT_NAMES } from './fonts';
import { renderDocumentHtml } from './render-document';
import type { DocumentView } from './types';

describe('fonts: a missing font file never breaks the document', () => {
  const html = renderDocumentHtml({
    label: 'QUOTATION',
    number: 'VAT/2026/12/204',
    version: 1,
    issuedOn: '2026-12-20',
    validUntil: null,
    watermark: null,
    currency: 'AED',
    billingInterval: 'MONTHLY',
    seller: {
      legalName: 'Vista',
      addressLines: [],
      trn: null,
      phone: null,
      additionalPhones: [],
      email: null,
      website: null,
    },
    client: { name: 'C', attention: null, city: null, country: null },
    theme: {
      primaryColor: '#1E9E4F',
      accentColor: '#0B3D5C',
      pricingStyle: 'SIMPLE',
    },
    cover: { submittedToLabel: 'Submitted to', serviceLabel: 'Service :-' },
    fields: { serviceTitle: null, contractPeriod: null },
    images: {
      logo: null,
      cover: null,
      watermark: null,
      clientLogos: null,
      footerStrip: null,
      qrCode: null,
    },
    sections: [],
    lines: [],
    totals: {
      vatRate: '5.00',
      subtotal: '0.00',
      discountTotal: '0.00',
      vatAmount: '0.00',
      total: '0.00',
    },
  } satisfies DocumentView);

  it('the stored HTML names both fonts by token, never by bytes', () => {
    for (const name of FONT_NAMES) expect(html).toContain(`asset:font/${name}`);
    expect(html).not.toContain('data:font');
  });

  it('drops only the @font-face rule whose file is missing, leaving no empty url()', () => {
    const out = inlineAssets(html, (ref) =>
      ref.kind === 'font' && ref.name === 'noto-sans-bold'
        ? null
        : 'data:font/ttf;base64,AA',
    );
    expect(out.match(/@font-face/g)).toHaveLength(1);
    expect(out).toMatch(/@font-face[^}]*font-weight: 400/);
    expect(out).not.toMatch(/url\(\s*\)/);
    expect(out).not.toContain('asset:font');
    expect(out).toContain('<body');
  });

  it('with both fonts missing, no @font-face rule is left and the rest of the style stays', () => {
    const out = inlineAssets(html, () => null);
    expect(out).not.toContain('@font-face');
    expect(out).not.toMatch(/url\(\s*\)/);
    expect(out).toContain('@page');
  });

  it('PdfService prints with the fallback fonts when the font files are gone (no throw)', async () => {
    const printed: string[] = [];
    const page = {
      setContent: (content: string) => {
        printed.push(content);
        return Promise.resolve();
      },
      pdf: () => Promise.resolve(Buffer.from('%PDF-1.4')),
    };
    const service = new PdfService({
      withPage: (job: (p: typeof page) => Promise<unknown>) => job(page),
    } as never);
    const pdf = await service.printHtml(html, new Map());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(printed[0]).not.toContain('@font-face');
    expect(printed[0]).not.toMatch(/url\(\s*\)/);
  });
});
