/** Section HTML (plan 19a, 5.4). The renderer prints the stored figures and does no arithmetic. */
import { brandImageToken, PAY_NOW_SLOT, SIGNATURE_SLOT } from './assets';
import { renderBlocks } from './blocks';
import type { SectionKind } from './content';
import {
  groupDigits,
  money,
  percent,
  periodWords,
  quantityText,
} from './format';
import type { Placeholders } from './marks';
import { html, SafeHtml } from './safe-html';
import type { DocumentSection, DocumentView, SalesDocumentLine } from './types';

const DEFAULT_TITLES: Record<SectionKind, string> = {
  COVER: '',
  INTRO: 'Introduction',
  ABOUT: 'About Us',
  CLIENTS: 'Our Existing Clients',
  SCOPE: 'Scope of Services',
  PRICING: 'Costing and Structure',
  PACKAGES: 'Packages and Plans',
  TERMS: 'Proposed Terms and Conditions',
  RESPONSIBILITIES: 'Client Responsibilities',
  SIGNATURE: 'Acceptance',
  CUSTOM: '',
};

export function sectionTitle(section: {
  kind: SectionKind;
  title: string | null;
}): string {
  return section.title ?? DEFAULT_TITLES[section.kind];
}

function includeLines(line: SalesDocumentLine): string[] {
  if (line.includes === null || line.includes.length === 0) return [];
  const text = (item: { name: string; note: string | null }): string =>
    item.note === null ? item.name : `${item.name} (${item.note})`;
  const included = line.includes.filter((item) => item.included).map(text);
  const excluded = line.includes.filter((item) => !item.included).map(text);
  return [
    ...(included.length === 0 ? [] : ['Included: ' + included.join('; ')]),
    ...(excluded.length === 0 ? [] : ['Not included: ' + excluded.join('; ')]),
  ];
}

function itemCell(line: SalesDocumentLine): SafeHtml {
  return html`<div class="name">${line.name}</div>
    ${
      line.description === null
        ? ''
        : html`<div class="desc">
            ${SafeHtml.raw(escapeBreaks(line.description))}
          </div>`
    }${includeLines(line).map((entry) => html`<div class="inc">${entry}</div>`)}`;
}

/** Plain text with its line breaks kept; the text is escaped by the `html` tag path below. */
function escapeBreaks(text: string): string {
  return html`${text}`.toString().replace(/\n/g, '<br>');
}

function pricingTable(view: DocumentView): SafeHtml {
  if (view.theme.pricingStyle === 'SIMPLE') {
    return html`<table class="data">
      <thead>
        <tr>
          <th class="n">#</th>
          <th>Service</th>
          <th class="r">Qty</th>
          <th class="r">Amount (${view.currency})</th>
        </tr>
      </thead>
      <tbody>
        ${view.lines.map(
          (line, i) =>
            html`<tr>
              <td class="n">${i + 1}</td>
              <td>${itemCell(line)}</td>
              <td class="r">${quantityText(line.quantity)}</td>
              <td class="r">${groupDigits(line.net)}</td>
            </tr>`,
        )}
      </tbody>
    </table>`;
  }
  return html`<table class="data">
    <thead>
      <tr>
        <th>Item</th>
        <th class="r">Qty</th>
        <th class="r">Unit price</th>
        <th class="r">Discount</th>
        <th class="r">Net</th>
        <th class="r">VAT</th>
        <th class="r">Total</th>
      </tr>
    </thead>
    <tbody>
      ${view.lines.map(
        (line) =>
          html`<tr>
            <td>${itemCell(line)}</td>
            <td class="r">${quantityText(line.quantity)}</td>
            <td class="r">
              ${groupDigits(line.unitPrice)}${
                line.vatMode === 'INCLUDED'
                  ? html`<div class="inc">incl. VAT</div>`
                  : ''
              }
            </td>
            <td class="r">
              ${Number(line.discount) === 0 ? '-' : groupDigits(line.discount)}
            </td>
            <td class="r">${groupDigits(line.net)}</td>
            <td class="r">${groupDigits(line.vat)}</td>
            <td class="r">${groupDigits(line.total)}</td>
          </tr>`,
      )}
    </tbody>
  </table>`;
}

function totalsBlock(view: DocumentView): SafeHtml {
  const { totals, currency } = view;
  const period = periodWords(view.billingInterval);
  const hasDiscount =
    totals.discountTotal !== null && Number(totals.discountTotal) !== 0;
  return html`<div class="totals">
    <div class="row">
      <span>Gross total</span><span>${money(totals.subtotal, currency)}</span>
    </div>
    ${
      hasDiscount && totals.discountTotal !== null
        ? html`<div class="row">
            <span>Discount (included above)</span
            ><span>${money(totals.discountTotal, currency)}</span>
          </div>`
        : ''
    }
    <div class="row">
      <span>VAT ${percent(totals.vatRate)}%</span
      ><span>${money(totals.vatAmount, currency)}</span>
    </div>
    <div class="row grand">
      <span>Total amount</span><span>${money(totals.total, currency)}</span>
    </div>
    ${
      period === null || view.heading !== undefined
        ? ''
        : html`<div class="note">All prices are ${period}.</div>`
    }
  </div>`;
}

function packagesBlock(section: DocumentSection): SafeHtml {
  const packages = section.packages ?? [];
  if (packages.length === 0) return SafeHtml.raw('');
  return html`<div class="pkgs">
    ${packages.map(
      (pkg) =>
        html`<div class="pkg">
          <div class="pname">${pkg.name}</div>
          ${
            pkg.tagline === null
              ? ''
              : html`<div class="ptag">${pkg.tagline}</div>`
          }
          <div class="pprice">${pkg.price ?? 'Price on request'}</div>
          ${pkg.lines.map(
            (line) =>
              html`<div class="${line.included ? 'pline' : 'pline off'}">
                ${line.included ? '+' : '-'}
                ${line.name}${line.note === null ? '' : ` (${line.note})`}
              </div>`,
          )}
        </div>`,
    )}
  </div>`;
}

function signatureBlock(): SafeHtml {
  return html`<div class="signature">
    <div class="sig-grid">
      <div class="sig-field">Name</div>
      <div class="sig-field">Designation</div>
      <div class="sig-field tall">Signature</div>
      <div class="sig-field">Date</div>
      <div class="sig-field stamp">Company stamp</div>
    </div>
    ${SafeHtml.raw(SIGNATURE_SLOT)}
  </div>`;
}

/**
 * One enabled section. `signatureSlotHere` is true for the Acceptance section;
 * a document whose template has none gets the slot once, at the very end
 * (the caller adds it).
 */
export function renderSection(
  section: DocumentSection,
  view: DocumentView,
  placeholders: Placeholders,
): SafeHtml {
  const title = sectionTitle(section);
  const heading = title === '' ? '' : html`<h2 class="sec-title">${title}</h2>`;
  const cls = section.newPage ? 'sec newpage' : 'sec';
  const blocks = renderBlocks(section.blocks, placeholders);
  switch (section.kind) {
    case 'COVER':
      return SafeHtml.raw('');
    case 'INTRO':
    case 'ABOUT':
    case 'SCOPE':
    case 'TERMS':
    case 'RESPONSIBILITIES':
    case 'CUSTOM':
      return html`<section class="${cls}">${heading}${blocks}</section>`;
    case 'CLIENTS':
      // Nothing to show: no logos image and no text, so no bare heading either.
      if (view.images.clientLogos === null && section.blocks.length === 0) {
        return SafeHtml.raw('');
      }
      return html`<section class="${cls}">
        ${heading}${blocks}${
          view.images.clientLogos === null
            ? ''
            : html`<div class="clients-box">
                <img src="${brandImageToken(view.images.clientLogos)}" alt="" />
              </div>`
        }
      </section>`;
    case 'PRICING':
      return html`<section class="${cls}">
        ${heading}${blocks}${pricingTable(view)}${totalsBlock(view)}${SafeHtml.raw(PAY_NOW_SLOT)}
      </section>`;
    case 'PACKAGES':
      return html`<section class="${cls}">
        ${heading}${blocks}${packagesBlock(section)}
      </section>`;
    case 'SIGNATURE':
      return html`<section class="${cls}">
        ${heading}${blocks}${signatureBlock()}
      </section>`;
    default: {
      const unreachable: never = section.kind;
      return unreachable;
    }
  }
}

/** The Acceptance block on its own, for a template that switched the section off. */
export function trailingSignature(): SafeHtml {
  return html`<section class="sec">${signatureSlotOnly()}</section>`;
}

function signatureSlotOnly(): SafeHtml {
  return SafeHtml.raw(SIGNATURE_SLOT);
}
