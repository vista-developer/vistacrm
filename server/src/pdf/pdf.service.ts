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
import { imageSize } from '../common/image-size';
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

  /**
   * A profile picture: the image drawn as its centre square onto a
   * `side` x `side` canvas by Chromium and read back as WebP (PNG when the
   * encoder does not give WebP). Only pixels survive, so EXIF, GPS and any
   * trailing data are gone; Chromium applies the EXIF orientation when it
   * draws. Same locked-down page as `checkImage`. Null when Chromium cannot
   * decode the image or the result is not the expected square. A busy or
   * missing renderer is an error. Never call inside a transaction.
   */
  async squareImage(
    bytes: Buffer,
    contentType: string,
    side: number,
    quality: number,
  ): Promise<{
    bytes: Buffer;
    contentType: 'image/webp' | 'image/png';
  } | null> {
    const uri = `data:${contentType};base64,${bytes.toString('base64')}`;
    const markup =
      '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:">' +
      `</head><body><img id="probe" src="${uri}" alt=""></body></html>`;
    const dataUrl = await this.pool.withPage(
      async (page) => {
        await page.setContent(markup, { waitUntil: 'load' });
        return page.evaluate(
          async (size: number, webpQuality: number): Promise<string | null> => {
            const img = document.getElementById('probe');
            if (!(img instanceof HTMLImageElement)) return null;
            try {
              await img.decode();
            } catch {
              return null;
            }
            const width = img.naturalWidth;
            const height = img.naturalHeight;
            if (width === 0 || height === 0) return null;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const context = canvas.getContext('2d');
            if (context === null) return null;
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';
            const square = Math.min(width, height);
            context.drawImage(
              img,
              (width - square) / 2,
              (height - square) / 2,
              square,
              square,
              0,
              0,
              size,
              size,
            );
            const webp = canvas.toDataURL('image/webp', webpQuality);
            return webp.startsWith('data:image/webp')
              ? webp
              : canvas.toDataURL('image/png');
          },
          side,
          quality,
        );
      },
      { javaScript: true },
    );
    return this.checkedSquare(dataUrl, side);
  }

  private checkedSquare(
    dataUrl: string | null,
    side: number,
  ): { bytes: Buffer; contentType: 'image/webp' | 'image/png' } | null {
    if (dataUrl === null) return null;
    const match =
      /^data:(image\/webp|image\/png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (match === null) return null;
    const contentType = match[1] === 'image/webp' ? 'image/webp' : 'image/png';
    const out = Buffer.from(match[2] ?? '', 'base64');
    const size = imageSize(out);
    if (size === null || size.width !== side || size.height !== side) {
      this.logger.warn('[pdf:squareImage] unexpected output');
      return null;
    }
    return { bytes: out, contentType };
  }
}
