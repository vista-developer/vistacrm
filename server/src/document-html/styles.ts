/**
 * The stylesheet of the document (plan 19a, 5.4), built from the two brand
 * colours. Colours are written only here, after `assertColor`, and only as
 * custom properties and in the `@page` margin boxes (which cannot read custom
 * properties). Printing is A4 without margins, apart from a hairline at the
 * bottom: Chromium counts pages only in a page margin box, and draws that box
 * only when its margin is not zero. The box is lifted out of the hairline, so
 * the page number stands centred at the top of the footer, above the contact
 * details, whose height is worked out from their number of lines. The header,
 * footer, brand strip and watermark are `position: fixed`, which Chromium
 * repeats on every printed page, and the flowing content sits in a one-cell
 * table whose empty `thead` and `tfoot` repeat as spacers so text never runs
 * under them. The cover page has no page number.
 */
import { assertColor, INK, readableOn } from './colors';
import { fontToken } from './assets';
import { PROFORMA_CSS } from './proforma-blocks';

/** Just enough margin for the page number box to exist; too thin to see. */
const PAGE_BOTTOM_MM = 0.1;
const STRIP_MM = 9;
const PAGE_NUMBER_MM = 5;
export const HEADER_SPACER_MM = 26;
/** One line of contact details: 8pt text at a line height of 1.5. */
const CONTACT_LINE_MM = 4.24;
/** White space between the contact details and the strip or the paper edge. */
const CONTACT_GAP_MM = 3;
const CONTACT_EDGE_MM = 6;
/** White space between the flowing text and the page number. */
const FOOTER_CLEARANCE_MM = 3;

const FONT_STACK = "'Noto Sans', 'Segoe UI', Arial, Helvetica, sans-serif";

/** Millimetres with two decimals, without floating point tails. */
function mm(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildStyles(input: {
  primaryColor: string;
  accentColor: string;
  hasCover: boolean;
  hasStrip: boolean;
  /** Lines of contact details in the footer; 0 when there are none. */
  contactLines: number;
  /** Adds the proforma heading and payment rules; false leaves the quotation CSS as it was. */
  proforma?: boolean;
}): string {
  const primary = assertColor(input.primaryColor);
  const accent = assertColor(input.accentColor);
  const onPrimary = readableOn(primary);
  const onAccent = readableOn(accent);
  // From the paper edge up: strip, gap, contact details, page number.
  const contactGap = input.hasStrip ? CONTACT_GAP_MM : CONTACT_EDGE_MM;
  const contactHeight = mm(input.contactLines * CONTACT_LINE_MM);
  const numberFrom = mm(
    (input.hasStrip ? STRIP_MM : 0) + contactGap + contactHeight + 1,
  );
  const footerHeight = mm(numberFrom + PAGE_NUMBER_MM);
  const coverPage = input.hasCover
    ? `@page :first { margin: 0;
  @bottom-center { content: none; } }`
    : '';

  return `
@font-face { font-family: 'Noto Sans'; font-weight: 400; src: url(${fontToken('noto-sans-regular')}) format('truetype'); }
@font-face { font-family: 'Noto Sans'; font-weight: 700; src: url(${fontToken('noto-sans-bold')}) format('truetype'); }
@page { size: A4; margin: 0 0 ${PAGE_BOTTOM_MM}mm 0;
  @bottom-center { content: 'Page ' counter(page) ' of ' counter(pages); color: #000000; font: 8pt ${FONT_STACK}; text-align: center; box-sizing: border-box; height: ${PAGE_NUMBER_MM}mm; margin-top: -${footerHeight}mm; margin-bottom: ${numberFrom}mm; }
}
${coverPage}
:root { --brand-primary: ${primary}; --brand-accent: ${accent}; --on-primary: ${onPrimary}; --on-accent: ${onAccent}; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: ${FONT_STACK}; font-size: 9.5pt; line-height: 1.45; color: ${INK}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
img { display: block; }

/* running header and footer (print), brand watermark and DRAFT mark */
.run-header { position: fixed; top: 0; left: 0; right: 0; height: 22mm; padding: 7mm 14mm 0; display: flex; justify-content: space-between; align-items: flex-start; z-index: 1; }
.run-header .logo { max-height: 13mm; max-width: 55mm; object-fit: contain; }
.run-header .qr { height: 14mm; width: 14mm; object-fit: contain; }
.run-footer { position: fixed; bottom: 0; left: 0; right: 0; height: ${footerHeight}mm; display: flex; flex-direction: column; justify-content: flex-end; z-index: 1; }
.run-footer .contact { display: flex; justify-content: space-between; align-items: flex-start; gap: 6mm; padding: 0 14mm; min-height: ${contactHeight}mm; margin-bottom: ${contactGap}mm; font-size: 8pt; line-height: 1.5; color: ${INK}; }
.run-footer .contact .col { flex: none; }
.run-footer .contact .col.wide { flex: 0 1 auto; max-width: 82mm; }
.run-footer .contact .item { display: flex; align-items: flex-start; gap: 1.8mm; }
.run-footer .contact .item svg { width: 3.2mm; height: 3.2mm; margin-top: 0.5mm; fill: var(--brand-accent); flex: none; }
.run-footer .contact .item span { overflow-wrap: anywhere; }
.run-footer .strip { width: 100%; height: ${STRIP_MM}mm; object-fit: cover; }
.wm-image { position: fixed; top: 50%; left: 50%; width: 120mm; max-height: 150mm; object-fit: contain; transform: translate(-50%, -50%); opacity: 0.08; z-index: 0; }
.wm-text { position: fixed; top: 50%; left: 0; right: 0; margin-top: -30mm; text-align: center; font-size: 110pt; font-weight: 700; line-height: 1; color: rgba(120, 120, 120, 0.16); transform: rotate(-35deg); z-index: 50; }

/* the flowing content and its repeating spacers */
table.flow { width: 100%; border-collapse: collapse; }
table.flow td { padding: 0; }
.sp-h { height: ${HEADER_SPACER_MM}mm; }
.sp-f { height: ${mm(footerHeight + FOOTER_CLEARANCE_MM)}mm; }
.page-body { padding: 0 14mm; }

/* the cover page */
.cover { position: relative; width: 210mm; height: 297mm; overflow: hidden; background: #ffffff; break-after: page; z-index: 10; }
.cover .photo { position: absolute; top: 0; left: 0; width: 210mm; height: 168mm; object-fit: cover; }
.cover .photo-fallback { position: absolute; top: 0; left: 0; width: 210mm; height: 168mm; background: linear-gradient(135deg, var(--brand-primary), var(--brand-accent)); }
.cover svg.swoosh { position: absolute; top: 0; left: 0; width: 210mm; height: 297mm; }
.cover .chip { position: absolute; top: 9mm; background: #ffffff; padding: 2.5mm; border-radius: 2mm; }
.cover .chip.left { left: 12mm; }
.cover .chip.right { right: 12mm; }
.cover .chip img.logo { max-height: 15mm; max-width: 58mm; object-fit: contain; }
.cover .chip img.qr { height: 20mm; width: 20mm; object-fit: contain; }
.cover .details { position: absolute; left: 18mm; right: 18mm; top: 182mm; }
.cover .label { font-size: 12pt; font-weight: 700; color: var(--brand-primary); margin: 0 0 1.5mm; }
.cover .client { font-size: 22pt; font-weight: 700; line-height: 1.2; margin: 0 0 1.5mm; overflow-wrap: anywhere; }
.cover .place { font-size: 11pt; color: #444444; margin: 0 0 7mm; }
.cover .meta { font-size: 11pt; margin: 0 0 1.5mm; }
.cover .meta strong { color: var(--brand-accent); }
.cover .service { margin-top: 7mm; font-size: 12pt; font-weight: 700; color: var(--brand-accent); overflow-wrap: anywhere; }

/* sections and blocks */
.sec { margin: 0 0 7mm; }
.sec.newpage { break-before: page; }
.sec-title { font-size: 16pt; font-weight: 700; color: var(--brand-primary); margin: 0 0 3.5mm; break-after: avoid; }
.blk-h1, .blk-h2, .blk-h3 { margin: 4mm 0 2mm; font-weight: 700; break-after: avoid; }
.blk-h1 { font-size: 13pt; color: var(--brand-primary); }
.blk-h2 { font-size: 11.5pt; color: var(--brand-accent); }
.blk-h3 { font-size: 10pt; }
.blk-p { margin: 0 0 2.5mm; overflow-wrap: anywhere; }
.blk-list { margin: 0 0 3mm; padding-left: 6mm; }
.blk-list li { margin: 0 0 1.2mm; overflow-wrap: anywhere; }
.pb { break-after: page; height: 0; }
.hl { font-weight: 700; color: var(--brand-primary); }
.lab { margin: 0 0 2.5mm; break-inside: avoid; }
.lab-label { display: inline-block; padding: 0.8mm 3mm; background: var(--brand-primary); color: var(--on-primary); font-weight: 700; border-left: 1.2mm solid var(--brand-accent); margin-bottom: 1mm; }
.lab-text { margin: 0; overflow-wrap: anywhere; }
table.data { width: 100%; border-collapse: collapse; margin: 0 0 4mm; font-size: 9pt; }
table.data thead { display: table-header-group; }
table.data th { background: var(--brand-primary); color: var(--on-primary); text-align: left; padding: 1.8mm 2.5mm; font-weight: 700; }
table.data td { padding: 1.8mm 2.5mm; vertical-align: top; border-bottom: 0.2mm solid #D9DEDB; overflow-wrap: anywhere; }
table.data tbody tr:nth-child(even) td { background: #F4F7F5; }
table.data tr { break-inside: avoid; }
table.data .n { width: 9mm; text-align: center; }
table.data .r { text-align: right; white-space: nowrap; }
table.data .name { font-weight: 700; }
table.data .desc { color: #555555; font-size: 8.5pt; }
table.data .inc { color: #555555; font-size: 8pt; }
.totals { width: 92mm; margin: 0 0 4mm auto; font-size: 9.5pt; break-inside: avoid; }
.totals .row { display: flex; justify-content: space-between; padding: 1.2mm 2.5mm; border-bottom: 0.2mm solid #D9DEDB; }
.totals .row.grand { background: var(--brand-primary); color: var(--on-primary); font-weight: 700; font-size: 11pt; border-bottom: 0; }
.totals .note { text-align: right; color: #555555; font-size: 8pt; padding-top: 1.5mm; }
.pkgs { display: flex; gap: 4mm; align-items: stretch; margin-bottom: 4mm; }
.pkg { flex: 1; border: 0.3mm solid #D9DEDB; border-top: 1.2mm solid var(--brand-primary); padding: 3mm; break-inside: avoid; min-width: 0; }
.pkg .pname { font-weight: 700; font-size: 11pt; color: var(--brand-accent); }
.pkg .ptag { color: #555555; font-size: 8.5pt; margin-bottom: 2mm; }
.pkg .pprice { font-weight: 700; font-size: 12pt; margin: 2mm 0; color: var(--brand-primary); }
.pkg .pline { font-size: 8.5pt; margin: 0.8mm 0; overflow-wrap: anywhere; }
.pkg .pline.off { color: #888888; }
.clients-box { border: 0.3mm solid #D9DEDB; padding: 4mm; margin: 2mm 0 4mm; break-inside: avoid; text-align: center; }
.clients-box img { max-width: 100%; max-height: 120mm; margin: 0 auto; }
.signature { margin-top: 4mm; break-inside: avoid; }
.sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 9mm 10mm; margin-top: 4mm; }
.sig-field { border-bottom: 0.3mm solid #444444; height: 12mm; font-size: 8.5pt; color: #555555; display: flex; align-items: flex-end; }
.sig-field.tall { height: 22mm; }
.sig-field.stamp { grid-column: span 2; height: 26mm; }

/* the stored HTML read in a browser (19b refines its own page) */
@media screen {
  body { background: #E9ECEA; }
  .run-header, .run-footer { position: static; height: auto; }
  .run-header { padding: 6mm 14mm; }
  .run-footer .contact { flex-wrap: wrap; margin-bottom: 4mm; }
  .wm-image { display: none; }
  .wm-text { position: absolute; }
  .doc { width: 210mm; margin: 0 auto; background: #ffffff; }
  .cover { height: 297mm; }
  .sp-h, .sp-f { height: 4mm; }
  .page-body { padding-top: 4mm; }
}
${input.proforma === true ? PROFORMA_CSS : ''}`;
}
