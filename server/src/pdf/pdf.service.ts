import { Injectable, Logger } from '@nestjs/common';
import {
  brandImageIdsIn,
  inlineAssets,
  type AssetResolver,
} from '../document-html/assets';
import { fontDataUri } from '../document-html/fonts';
import { renderDocumentHtml } from '../document-html/render-document';
import type { DocumentView } from '../document-html/types';
import { PDF_HTML_MAX_BYTES } from '../common/constants';
import { ChromiumPool } from './chromium-pool';
import { PdfRenderError } from './pdf.errors';

/** Brand image id to data URI. A missing id leaves that image out. */
export type PdfAssets = ReadonlyMap<string, string>;

/**
 * Sales documents as PDF (plan 19a, 5.1). The shared renderer behind
 * quotations now and proformas later: it builds the HTML through
 * `document-html` and prints it with the shared Chromium. It reads no
 * database, storage or setting, and no transaction is ever open around it.
 */
@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  constructor(private readonly pool: ChromiumPool) {}

  /**
   * The HTML with asset tokens (what is stored next to the PDF) and the PDF
   * of the same HTML with every token inlined.
   */
  async renderSalesDocument(
    view: DocumentView,
    assets: PdfAssets,
  ): Promise<{ pdf: Buffer; html: string }> {
    const html = renderDocumentHtml(view);
    return { html, pdf: await this.printHtml(html, assets) };
  }

  /** Prints already-built HTML (with tokens) to PDF. */
  async printHtml(html: string, assets: PdfAssets): Promise<Buffer> {
    const resolve: AssetResolver = (ref) =>
      ref.kind === 'font'
        ? fontDataUri(ref.name)
        : (assets.get(ref.id) ?? null);
    const inlined = inlineAssets(html, resolve);
    if (Buffer.byteLength(inlined, 'utf8') > PDF_HTML_MAX_BYTES) {
      this.logger.error('[pdf:render] html too large');
      throw new PdfRenderError('html_too_large');
    }
    return this.pool.withPage(async (page) => {
      await page.setContent(inlined, { waitUntil: 'load' });
      const pdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      });
      return Buffer.from(pdf);
    });
  }

  /** The brand image ids a stored document refers to. */
  imageIdsOf(html: string): string[] {
    return brandImageIdsIn(html);
  }

  /**
   * True when Chromium can decode the image: it is loaded as a data URI in a
   * blank page of our own fixed markup (no network, no script in it) and must
   * have a natural width. A busy or missing renderer is an error, not false.
   */
  async checkImage(bytes: Buffer, contentType: string): Promise<boolean> {
    const uri = `data:${contentType};base64,${bytes.toString('base64')}`;
    const markup =
      '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:">' +
      `</head><body><img id="probe" src="${uri}" alt=""></body></html>`;
    return this.pool.withPage(
      async (page) => {
        await page.setContent(markup, { waitUntil: 'load' });
        const width = await page.evaluate(() => {
          const img = document.getElementById('probe');
          return img instanceof HTMLImageElement ? img.naturalWidth : 0;
        });
        return width > 0;
      },
      { javaScript: true },
    );
  }
}
