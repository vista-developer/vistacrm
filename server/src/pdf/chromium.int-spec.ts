/**
 * Opt-in smoke test with the REAL Chromium (plan 19a, 7). Not part of
 * `npm test` (the file name does not end in `.spec.ts`). Run it with
 *
 *   node --experimental-vm-modules node_modules/jest/bin/jest.js --config ./test/jest-pdf.json
 *
 * (the `test:pdf` script should be that command). It needs
 * the browser puppeteer downloaded (or PUPPETEER_EXECUTABLE_PATH).
 */
import { Logger } from '@nestjs/common';
import { PDF_RENDER_TIMEOUT_MS } from '../common/constants';
import type { DocumentView } from '../document-html/types';
import { SAMPLE_CLIENT, SAMPLE_LINES } from '../document-html/sample-view';
import { withFreshIds } from '../quotation-templates/quotation-snapshot';
import { STANDARD_TEMPLATES } from '../quotation-templates/standard-templates';
import { ChromiumPool, type PuppeteerLoader } from './chromium-pool';
import { PdfService } from './pdf.service';

jest.setTimeout(PDF_RENDER_TIMEOUT_MS * 2);

/**
 * The app's own loader uses Node's require, which Jest replaces with its
 * module system (puppeteer 26 is ESM-first). Here puppeteer is loaded with a
 * native dynamic import, which needs `--experimental-vm-modules` (the flag
 * `npm test` already uses).
 */
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const nativeImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<{ default?: unknown } & Record<string, unknown>>;
const loader: PuppeteerLoader = () => ({
  launch: async (options) => {
    const mod = await nativeImport('puppeteer');
    const api = (mod.default ?? mod) as {
      launch: (
        o: Record<string, unknown>,
      ) => ReturnType<ReturnType<PuppeteerLoader>['launch']>;
    };
    return api.launch(options);
  },
});

/** A 2 x 2 PNG, enough for the image probe. */
const PNG_2X2 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHhgCAh6X4CYAAAAASUVORK5CYII=',
  'base64',
);

function pageCount(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? [])
    .length;
}

function view(): DocumentView {
  const [template] = STANDARD_TEMPLATES;
  if (template === undefined) throw new Error('no standard template');
  const content = withFreshIds(template.content);
  return {
    label: 'QUOTATION',
    number: 'VAT/2026/12/204',
    version: 1,
    issuedOn: '2026-12-20',
    validUntil: '2027-01-19',
    watermark: 'PREVIEW',
    currency: 'AED',
    billingInterval: 'MONTHLY',
    seller: {
      legalName: 'Vista Financials Accounting and Taxation FZC',
      addressLines: [
        '2001 - 2007, 20th Floor, The Exchange Tower',
        'Business Bay, Dubai',
        'P.O. Box 71706',
      ],
      trn: null,
      phone: '+97147700786',
      additionalPhones: ['+971581064261'],
      email: 'tax@TheVistaCorp.com',
      website: 'www.TheVistaCorp.com',
    },
    client: { ...SAMPLE_CLIENT },
    theme: {
      primaryColor: template.primaryColor,
      accentColor: template.accentColor,
      pricingStyle: template.pricingStyle,
    },
    cover: content.cover,
    fields: {
      serviceTitle: content.defaults.serviceTitle,
      contractPeriod: content.defaults.contractPeriod,
    },
    images: {
      logo: null,
      cover: null,
      watermark: null,
      clientLogos: null,
      footerStrip: null,
      qrCode: null,
    },
    sections: content.sections,
    lines: SAMPLE_LINES.map((line) => ({
      name: line.name,
      description: line.description,
      includes: null,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      vatMode: 'ADDED' as const,
      discount: '0.00',
      net: line.unitPrice,
      vat: '0.00',
      total: line.unitPrice,
    })),
    totals: {
      vatRate: '5.00',
      subtotal: '2500.00',
      discountTotal: '0.00',
      vatAmount: '125.00',
      total: '2625.00',
    },
  };
}

describe('real Chromium', () => {
  let pool: ChromiumPool;
  let pdf: PdfService;

  beforeAll(() => {
    if (process.env.PDF_TEST_VERBOSE !== '1') Logger.overrideLogger(false);
    pool = new ChromiumPool(loader, null);
    pdf = new PdfService(pool);
  });
  afterAll(async () => {
    await pool.onModuleDestroy();
    Logger.overrideLogger(['log', 'warn', 'error']);
  });

  it('prints the default standard template as a PDF of two pages or more', async () => {
    const out = await pdf.renderSalesDocument(view(), new Map());
    expect(out.pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(out.pdf.length).toBeGreaterThan(5_000);
    expect(pageCount(out.pdf)).toBeGreaterThanOrEqual(2);
    // The stored HTML carries tokens, never the font bytes.
    expect(out.html).toContain('asset:font/noto-sans-regular');
    expect(out.html).not.toContain('data:font');
  });

  it('prints the same document twice on one shared browser', async () => {
    const a = await pdf.renderSalesDocument(view(), new Map());
    const b = await pdf.renderSalesDocument(view(), new Map());
    expect(pageCount(a.pdf)).toBe(pageCount(b.pdf));
    expect(a.html).toBe(b.html);
  });

  it('checks images: a real PNG decodes, junk does not', async () => {
    await expect(pdf.checkImage(PNG_2X2, 'image/png')).resolves.toBe(true);
    await expect(
      pdf.checkImage(Buffer.from('not an image'), 'image/png'),
    ).resolves.toBe(false);
  });

  it('never fetches a remote URL: the page loads with the blocked image empty', async () => {
    const natural = await pool.withPage(
      async (page) => {
        await page.setContent(
          '<!DOCTYPE html><html><body><img id="p" src="https://example.com/x.png"></body></html>',
          { waitUntil: 'load' },
        );
        return page.evaluate(() => {
          const img = document.getElementById('p');
          return img instanceof HTMLImageElement ? img.naturalWidth : -1;
        });
      },
      { javaScript: true },
    );
    expect(natural).toBe(0);
  });
});
