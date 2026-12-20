/* eslint-disable @typescript-eslint/no-unsafe-return */
import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { brandImageToken } from '../document-html/assets';
import type { TemplateSection } from '../document-html/content';
import type { DocumentView } from '../document-html/types';
import type { ChromiumPool } from './chromium-pool';
import { PdfRenderError } from './pdf.errors';
import { PdfService } from './pdf.service';

beforeAll(() => Logger.overrideLogger(false));
afterAll(() => Logger.overrideLogger(['log', 'warn', 'error']));

const IMAGE = '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01';

const section = (kind: TemplateSection['kind']): TemplateSection => ({
  id: randomUUID(),
  kind,
  enabled: true,
  title: null,
  newPage: false,
  blocks: [],
  packageIds: [],
});

function view(logo: string | null = IMAGE): DocumentView {
  return {
    label: 'QUOTATION',
    number: 'QT-2026-0001',
    version: 1,
    issuedOn: '2026-12-20',
    validUntil: '2027-01-19',
    watermark: 'DRAFT',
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
    client: { name: 'Client', attention: null, city: null, country: null },
    theme: {
      primaryColor: '#1E9E4F',
      accentColor: '#0B3C5D',
      pricingStyle: 'SIMPLE',
    },
    cover: { submittedToLabel: 'Submitted to', serviceLabel: 'Service :-' },
    fields: { serviceTitle: null, contractPeriod: null },
    images: {
      logo,
      cover: null,
      watermark: null,
      clientLogos: null,
      footerStrip: null,
      qrCode: null,
    },
    sections: [section('COVER'), section('PRICING')],
    lines: [],
    totals: {
      vatRate: '5.00',
      subtotal: '0.00',
      discountTotal: '0.00',
      vatAmount: '0.00',
      total: '0.00',
    },
  };
}

function build() {
  const page = {
    content: [] as string[],
    setContent: jest.fn((html: string) => {
      page.content.push(html);
      return Promise.resolve();
    }),
    pdf: jest.fn(() =>
      Promise.resolve(new Uint8Array(Buffer.from('%PDF-1.7 fake'))),
    ),
    evaluate: jest.fn(() => Promise.resolve(100)),
  };
  const calls: { options: unknown }[] = [];
  const pool = {
    withPage: jest.fn(
      (job: (p: unknown) => Promise<unknown>, options?: unknown) => {
        calls.push({ options });
        return job(page);
      },
    ),
  };
  const service = new PdfService(pool as unknown as ChromiumPool);
  return { service, pool, page, calls };
}

describe('PdfService.renderSalesDocument', () => {
  it('returns the PDF and the stored HTML, which still holds tokens, not data', async () => {
    const h = build();
    const { pdf, html } = await h.service.renderSalesDocument(
      view(),
      new Map([[IMAGE, 'data:image/png;base64,AAAA']]),
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(html).toContain(brandImageToken(IMAGE));
    expect(html).not.toContain('data:image/png;base64,AAAA');
  });

  it('prints the HTML with every token inlined, and the A4 print options', async () => {
    const h = build();
    await h.service.renderSalesDocument(
      view(),
      new Map([[IMAGE, 'data:image/png;base64,AAAA']]),
    );
    const printed = h.page.content[0] ?? '';
    expect(printed).toContain('data:image/png;base64,AAAA');
    expect(printed).not.toContain('asset:');
    expect(printed).toContain('data:font/');
    expect(h.page.pdf).toHaveBeenCalledWith({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
  });

  it('leaves out an image the caller could not load, and still renders', async () => {
    const h = build();
    await h.service.renderSalesDocument(view(), new Map());
    const printed = h.page.content[0] ?? '';
    expect(printed).not.toContain(IMAGE);
    expect(h.page.pdf).toHaveBeenCalledTimes(1);
  });

  it('runs with JavaScript off (the default job options)', async () => {
    const h = build();
    await h.service.renderSalesDocument(view(null), new Map());
    expect(h.calls[0]?.options).toBeUndefined();
  });

  it('passes a renderer failure through as 503', async () => {
    const h = build();
    h.pool.withPage.mockRejectedValueOnce(new PdfRenderError('timeout'));
    await expect(
      h.service.renderSalesDocument(view(), new Map()),
    ).rejects.toBeInstanceOf(PdfRenderError);
  });

  it('refuses HTML over the size limit before it reaches Chromium', async () => {
    const h = build();
    const big = 'data:image/png;base64,' + 'A'.repeat(26 * 1024 * 1024);
    await expect(
      h.service.renderSalesDocument(view(), new Map([[IMAGE, big]])),
    ).rejects.toBeInstanceOf(PdfRenderError);
    expect(h.pool.withPage).not.toHaveBeenCalled();
  });
});

describe('PdfService.checkImage', () => {
  it('asks Chromium to decode the image in a blank page with its own CSP, and says yes for a width', async () => {
    const h = build();
    await expect(
      h.service.checkImage(Buffer.from('x'), 'image/png'),
    ).resolves.toBe(true);
    expect(h.calls[0]?.options).toEqual({ javaScript: true });
    const markup = h.page.content[0] ?? '';
    expect(markup).toContain("default-src 'none'");
    expect(markup).toContain('data:image/png;base64,');
    expect(markup).not.toContain('<script');
  });

  it('says no for an image with no natural width', async () => {
    const h = build();
    h.page.evaluate.mockResolvedValueOnce(0);
    await expect(
      h.service.checkImage(Buffer.from('x'), 'image/jpeg'),
    ).resolves.toBe(false);
  });

  it('is an error, not a no, when the renderer is busy or down', async () => {
    const h = build();
    h.pool.withPage.mockRejectedValueOnce(new PdfRenderError('launch_failed'));
    await expect(
      h.service.checkImage(Buffer.from('x'), 'image/png'),
    ).rejects.toBeInstanceOf(PdfRenderError);
  });
});

describe('PdfService.imageIdsOf', () => {
  it('lists the brand images a stored document names', async () => {
    const h = build();
    const { html } = await h.service.renderSalesDocument(view(), new Map());
    expect(h.service.imageIdsOf(html)).toEqual([IMAGE]);
  });
});
