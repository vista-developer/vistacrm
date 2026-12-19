import { Injectable, Logger } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type PDFDocumentClass from 'pdfkit';
import { PDF_LOGO_BOX } from '../common/constants';
import {
  groupDigits,
  longDate,
  money,
  percent,
  periodWords,
  quantityText,
} from './pdf-format';
import type {
  RenderOptions,
  SalesDocument,
  SalesDocumentLine,
} from './pdf.types';

// pdfkit's CommonJS build loads fontkit, which is ES-module only. Node loads
// it fine; Jest cannot, and would then fail every spec that merely imports a
// class that depends on this one. Loading pdfkit on first use, through Node's
// own require, keeps both working.
const nodeRequire = createRequire(__filename);
let pdfkit: typeof PDFDocumentClass | null = null;
function newDocument(options: PDFKit.PDFDocumentOptions): PDFKit.PDFDocument {
  pdfkit ??= nodeRequire('pdfkit') as typeof PDFDocumentClass;
  return new pdfkit(options);
}

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 40;
const CONTENT_WIDTH = PAGE.width - MARGIN * 2;
const BOTTOM = PAGE.height - 60;
const INK = '#1a1a1a';
const MUTED = '#666666';
const RULE = '#cccccc';
const HEAD_FILL = '#f0f0f0';

/** Column x offsets and widths of the lines table, left to right. */
const COLS = {
  item: { x: MARGIN, w: 165 },
  qty: { x: MARGIN + 165, w: 40 },
  price: { x: MARGIN + 205, w: 75 },
  discount: { x: MARGIN + 280, w: 55 },
  net: { x: MARGIN + 335, w: 60 },
  vat: { x: MARGIN + 395, w: 55 },
  total: { x: MARGIN + 450, w: 65 },
} as const;
const CELL_PAD = 4;

const FONT_DIR = resolve(__dirname, '../../assets/fonts');
const NOTO_REGULAR = resolve(FONT_DIR, 'NotoSans-Regular.ttf');
const NOTO_BOLD = resolve(FONT_DIR, 'NotoSans-Bold.ttf');

type Fonts = { regular: string; bold: string; unicode: boolean };

/** What the built-in Helvetica can print: Latin-1. Anything else becomes "?". */
const NOT_LATIN1 = /[^\t\n\x20-\x7e\xa0-\xff]/g;

/**
 * Sales documents as PDF (plan 19, 5.1). The shared renderer behind
 * quotations now and proformas later: it takes a finished `SalesDocument` and
 * reads no database, storage or setting. A logo that cannot be drawn never
 * fails the render.
 */
@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);
  private readonly fonts: Fonts =
    existsSync(NOTO_REGULAR) && existsSync(NOTO_BOLD)
      ? { regular: 'Body', bold: 'Body-Bold', unicode: true }
      : { regular: 'Helvetica', bold: 'Helvetica-Bold', unicode: false };

  /**
   * True when pdfkit can draw the image: the check draws it into a throwaway
   * document. Never throws.
   */
  async checkLogo(buffer: Buffer): Promise<boolean> {
    try {
      const doc = newDocument({ size: 'A4', margin: 0 });
      const finished = this.collect(doc);
      let drawn = true;
      try {
        doc.image(buffer, 0, 0, {
          fit: [PDF_LOGO_BOX.width, PDF_LOGO_BOX.height],
        });
      } catch {
        drawn = false;
      }
      doc.end();
      // A corrupt body can fail only while the document is finished.
      await finished;
      return drawn;
    } catch {
      return false;
    }
  }

  /** The A4 PDF of a document, as bytes. */
  async renderSalesDocument(
    document: SalesDocument,
    options: RenderOptions = {},
  ): Promise<Buffer> {
    const doc = newDocument({
      size: 'A4',
      margin: MARGIN,
      bufferPages: true,
      compress: options.compress ?? true,
      info: { Title: `${document.label} ${document.number}` },
    });
    const finished = this.collect(doc);
    try {
      this.registerFonts(doc);
      this.draw(doc, document);
      this.finishPages(doc, document);
    } finally {
      doc.end();
    }
    return finished;
  }

  // --- drawing ---------------------------------------------------------------

  private draw(doc: PDFKit.PDFDocument, document: SalesDocument): void {
    this.header(doc, document);
    this.clientBlock(doc, document);
    let y = this.tableHeader(doc, doc.y + 8);
    for (const line of document.lines) {
      y = this.row(doc, line, y);
    }
    this.totals(doc, document, y);
    this.terms(doc, document);
  }

  private header(doc: PDFKit.PDFDocument, document: SalesDocument): void {
    const top = MARGIN;
    let textX = MARGIN;
    if (document.logo !== null) {
      try {
        doc.image(document.logo, MARGIN, top, {
          fit: [PDF_LOGO_BOX.width, PDF_LOGO_BOX.height],
        });
        textX = MARGIN + PDF_LOGO_BOX.width + 16;
      } catch (error) {
        this.logger.warn(
          `[pdf:render] logo skipped: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
    const sellerWidth = 250 - (textX - MARGIN);
    const seller = document.seller;
    doc.font(this.fonts.bold).fontSize(11).fillColor(INK);
    doc.text(this.t(seller.legalName), textX, top, { width: sellerWidth });
    doc.font(this.fonts.regular).fontSize(8.5).fillColor(MUTED);
    const details = [
      ...seller.addressLines,
      ...(seller.trn === null ? [] : [`TRN ${seller.trn}`]),
      ...(seller.phone === null ? [] : [seller.phone]),
      ...(seller.email === null ? [] : [seller.email]),
      ...(seller.website === null ? [] : [seller.website]),
    ];
    for (const detail of details) {
      doc.text(this.t(detail), textX, doc.y, { width: sellerWidth });
    }
    const leftBottom = doc.y;

    const rightX = MARGIN + 290;
    const rightW = CONTENT_WIDTH - 290;
    doc.font(this.fonts.bold).fontSize(20).fillColor(INK);
    doc.text(this.t(document.label), rightX, top, {
      width: rightW,
      align: 'right',
    });
    doc.font(this.fonts.regular).fontSize(9).fillColor(MUTED);
    const meta = [
      `${document.number} v${document.version}`,
      `Date: ${longDate(document.issuedOn)}`,
      ...(document.validUntil === null
        ? []
        : [`Valid until: ${longDate(document.validUntil)}`]),
    ];
    for (const item of meta) {
      doc.text(this.t(item), rightX, doc.y, { width: rightW, align: 'right' });
    }
    doc.y = Math.max(
      leftBottom,
      doc.y,
      top + (document.logo === null ? 0 : PDF_LOGO_BOX.height),
    );
    doc.moveTo(MARGIN, doc.y + 8).lineTo(PAGE.width - MARGIN, doc.y + 8);
    doc.strokeColor(RULE).lineWidth(0.5).stroke();
    doc.y += 16;
  }

  private clientBlock(doc: PDFKit.PDFDocument, document: SalesDocument): void {
    doc.font(this.fonts.regular).fontSize(8.5).fillColor(MUTED);
    doc.text('Prepared for', MARGIN, doc.y, { width: CONTENT_WIDTH });
    doc.font(this.fonts.bold).fontSize(11).fillColor(INK);
    doc.text(this.t(document.client.name), MARGIN, doc.y, {
      width: CONTENT_WIDTH,
    });
    if (document.client.attention !== null) {
      doc.font(this.fonts.regular).fontSize(9).fillColor(INK);
      doc.text(
        this.t(`Attention: ${document.client.attention}`),
        MARGIN,
        doc.y,
        { width: CONTENT_WIDTH },
      );
    }
  }

  private tableHeader(doc: PDFKit.PDFDocument, y: number): number {
    const height = 18;
    doc.rect(MARGIN, y, CONTENT_WIDTH, height).fill(HEAD_FILL);
    doc.font(this.fonts.bold).fontSize(8).fillColor(INK);
    const cell = (
      col: { x: number; w: number },
      text: string,
      align: 'left' | 'right',
    ): void => {
      doc.text(text, col.x + CELL_PAD, y + 5, {
        width: col.w - CELL_PAD * 2,
        align,
        lineBreak: false,
      });
    };
    cell(COLS.item, 'Item', 'left');
    cell(COLS.qty, 'Qty', 'right');
    cell(COLS.price, 'Unit price', 'right');
    cell(COLS.discount, 'Discount', 'right');
    cell(COLS.net, 'Net', 'right');
    cell(COLS.vat, 'VAT', 'right');
    cell(COLS.total, 'Total', 'right');
    return y + height;
  }

  /** Height of the item cell: name, description, then the package contents. */
  private itemHeight(doc: PDFKit.PDFDocument, line: SalesDocumentLine): number {
    const width = COLS.item.w - CELL_PAD * 2;
    doc.font(this.fonts.bold).fontSize(9);
    let height = doc.heightOfString(this.t(line.name), { width });
    doc.font(this.fonts.regular).fontSize(8);
    if (line.description !== null) {
      height += doc.heightOfString(this.t(line.description), { width });
    }
    for (const entry of this.includeLines(line)) {
      height += doc.heightOfString(this.t(entry), { width });
    }
    return height;
  }

  private includeLines(line: SalesDocumentLine): string[] {
    if (line.includes === null || line.includes.length === 0) return [];
    const row = (item: { name: string; note: string | null }): string =>
      item.note === null ? item.name : `${item.name} (${item.note})`;
    const included = line.includes.filter((item) => item.included).map(row);
    const excluded = line.includes.filter((item) => !item.included).map(row);
    return [
      ...(included.length === 0 ? [] : ['Included:']),
      ...included.map((entry) => `+ ${entry}`),
      ...(excluded.length === 0 ? [] : ['Not included:']),
      ...excluded.map((entry) => `- ${entry}`),
    ];
  }

  private row(
    doc: PDFKit.PDFDocument,
    line: SalesDocumentLine,
    startY: number,
  ): number {
    const height = Math.max(this.itemHeight(doc, line) + 10, 22);
    let y = startY;
    if (y + height > BOTTOM) {
      doc.addPage();
      y = this.tableHeader(doc, MARGIN);
    }
    const itemWidth = COLS.item.w - CELL_PAD * 2;
    doc.font(this.fonts.bold).fontSize(9).fillColor(INK);
    doc.text(this.t(line.name), COLS.item.x + CELL_PAD, y + 5, {
      width: itemWidth,
    });
    doc.font(this.fonts.regular).fontSize(8).fillColor(MUTED);
    if (line.description !== null) {
      doc.text(this.t(line.description), COLS.item.x + CELL_PAD, doc.y, {
        width: itemWidth,
      });
    }
    for (const entry of this.includeLines(line)) {
      doc.text(this.t(entry), COLS.item.x + CELL_PAD, doc.y, {
        width: itemWidth,
      });
    }
    const right = (
      col: { x: number; w: number },
      text: string,
      color: string = INK,
      dy = 5,
    ): void => {
      doc.font(this.fonts.regular).fontSize(9).fillColor(color);
      doc.text(text, col.x + CELL_PAD, y + dy, {
        width: col.w - CELL_PAD * 2,
        align: 'right',
        lineBreak: false,
      });
    };
    right(COLS.qty, quantityText(line.quantity));
    right(COLS.price, groupDigits(line.unitPrice));
    if (line.vatMode === 'INCLUDED') {
      doc.fontSize(7);
      right(COLS.price, 'incl. VAT', MUTED, 16);
    }
    right(
      COLS.discount,
      line.discount === '0' || Number(line.discount) === 0
        ? '-'
        : groupDigits(line.discount),
    );
    right(COLS.net, groupDigits(line.net));
    right(COLS.vat, groupDigits(line.vat));
    right(COLS.total, groupDigits(line.total));
    const end = y + height;
    doc.moveTo(MARGIN, end).lineTo(PAGE.width - MARGIN, end);
    doc.strokeColor(RULE).lineWidth(0.5).stroke();
    doc.y = end;
    return end;
  }

  private totals(
    doc: PDFKit.PDFDocument,
    document: SalesDocument,
    startY: number,
  ): void {
    const rows: { label: string; value: string; strong: boolean }[] = [
      {
        label: 'Subtotal',
        value: money(document.totals.subtotal, document.currency),
        strong: false,
      },
      ...(document.totals.discountTotal === null
        ? []
        : [
            {
              label: 'Discounts (included above)',
              value: money(document.totals.discountTotal, document.currency),
              strong: false,
            },
          ]),
      {
        label: `VAT ${percent(document.totals.vatRate)}%`,
        value: money(document.totals.vatAmount, document.currency),
        strong: false,
      },
      {
        label: 'Total',
        value: money(document.totals.total, document.currency),
        strong: true,
      },
    ];
    const needed = rows.length * 16 + 40;
    let y = startY + 14;
    if (y + needed > BOTTOM) {
      doc.addPage();
      y = MARGIN;
    }
    const labelX = MARGIN + 270;
    for (const entry of rows) {
      doc
        .font(entry.strong ? this.fonts.bold : this.fonts.regular)
        .fontSize(entry.strong ? 11 : 9)
        .fillColor(INK);
      doc.text(this.t(entry.label), labelX, y, {
        width: 120,
        lineBreak: false,
      });
      doc.text(this.t(entry.value), labelX + 120, y, {
        width: CONTENT_WIDTH - 270 - 120,
        align: 'right',
        lineBreak: false,
      });
      y += entry.strong ? 20 : 15;
    }
    const period = periodWords(document.billingInterval);
    if (period !== null) {
      doc.font(this.fonts.regular).fontSize(8).fillColor(MUTED);
      doc.text(`All prices are ${period}.`, labelX, y, {
        width: CONTENT_WIDTH - 270,
        align: 'right',
        lineBreak: false,
      });
      y += 14;
    }
    doc.y = y + 6;
  }

  private terms(doc: PDFKit.PDFDocument, document: SalesDocument): void {
    if (document.terms === null) return;
    if (doc.y + 60 > BOTTOM) doc.addPage();
    doc.font(this.fonts.bold).fontSize(9).fillColor(INK);
    doc.text('Terms and conditions', MARGIN, doc.y + 8, {
      width: CONTENT_WIDTH,
    });
    doc.font(this.fonts.regular).fontSize(8.5).fillColor(MUTED);
    doc.text(this.t(document.terms), MARGIN, doc.y + 2, {
      width: CONTENT_WIDTH,
    });
  }

  /** Page numbers on every page, and the DRAFT mark for a draft. */
  private finishPages(doc: PDFKit.PDFDocument, document: SalesDocument): void {
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      // Text below the bottom margin would add a page of its own.
      doc.page.margins.bottom = 0;
      doc.font(this.fonts.regular).fontSize(8).fillColor(MUTED);
      doc.text(
        `Page ${i - range.start + 1} of ${range.count}`,
        MARGIN,
        PAGE.height - 30,
        { width: CONTENT_WIDTH, align: 'center', lineBreak: false },
      );
      if (document.draft) this.watermark(doc);
    }
  }

  private watermark(doc: PDFKit.PDFDocument): void {
    doc.save();
    doc.fillColor('#888888').fillOpacity(0.15);
    doc.font(this.fonts.bold).fontSize(110);
    doc.rotate(-35, { origin: [PAGE.width / 2, PAGE.height / 2] });
    doc.text('DRAFT', 0, PAGE.height / 2 - 55, {
      width: PAGE.width,
      align: 'center',
      lineBreak: false,
    });
    doc.restore();
  }

  // --- helpers ---------------------------------------------------------------

  private registerFonts(doc: PDFKit.PDFDocument): void {
    if (!this.fonts.unicode) return;
    doc.registerFont(this.fonts.regular, NOTO_REGULAR);
    doc.registerFont(this.fonts.bold, NOTO_BOLD);
  }

  /** Text as the chosen font can print it. */
  private t(text: string): string {
    return this.fonts.unicode ? text : text.replace(NOT_LATIN1, '?');
  }

  private collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
    return new Promise<Buffer>((done, fail) => {
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => done(Buffer.concat(chunks)));
      doc.on('error', (error: Error) => fail(error));
    });
  }
}
