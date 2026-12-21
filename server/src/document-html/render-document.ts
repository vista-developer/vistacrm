/**
 * The one entry of the HTML renderer (plan 19a, 5.4): `renderDocumentHtml`
 * turns a finished `DocumentView` into one HTML document with asset tokens, no
 * script, no link and no remote URL. Every interpolation goes through
 * `escapeHtml`, the `html` tag or `renderMarks`.
 */
import { PAY_NOW_SLOT } from './assets';
import { assertColor } from './colors';
import { slashDate, longDate } from './format';
import {
  brandWatermark,
  footerContactLines,
  renderCover,
  runningFooter,
  runningHeader,
  textWatermark,
} from './frame';
import type { Placeholders } from './marks';
import { renderHeading, renderPayment } from './proforma-blocks';
import { renderSection, trailingSignature } from './sections';
import { html, SafeHtml } from './safe-html';
import { buildStyles } from './styles';
import type { DocumentView } from './types';

export const DOCUMENT_CSP =
  "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'";

export function placeholdersOf(view: DocumentView): Placeholders {
  return {
    client: view.client.name,
    attention: view.client.attention ?? '',
    service: view.fields.serviceTitle ?? '',
    contractPeriod: view.fields.contractPeriod ?? '',
    number: view.number,
    date: slashDate(view.issuedOn),
    validUntil: view.validUntil === null ? '' : longDate(view.validUntil),
    company: view.seller.legalName,
  };
}

export function renderDocumentHtml(view: DocumentView): string {
  const primary = assertColor(view.theme.primaryColor);
  const accent = assertColor(view.theme.accentColor);
  const placeholders = placeholdersOf(view);
  const enabled = view.sections.filter((section) => section.enabled);
  const hasCover = enabled.some((section) => section.kind === 'COVER');
  const body = enabled.filter((section) => section.kind !== 'COVER');
  const hasSignature = body.some((section) => section.kind === 'SIGNATURE');
  const hasPricing = body.some((section) => section.kind === 'PRICING');

  const content = html`${renderHeading(view)}${body.map((section) => renderSection(section, view, placeholders))}${renderPayment(view)}${
    hasSignature || view.signature === false ? '' : trailingSignature()
  }${hasPricing ? '' : SafeHtml.raw(PAY_NOW_SLOT)}`;

  const styles = buildStyles({
    primaryColor: primary,
    accentColor: accent,
    hasCover,
    hasStrip: view.images.footerStrip !== null,
    contactLines: footerContactLines(view),
    proforma: view.heading !== undefined || view.payment !== undefined,
  });
  const title = `${view.label} ${view.number}`;
  return html`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta http-equiv="Content-Security-Policy" content="${DOCUMENT_CSP}" />
        <title>${title}</title>
        <style>
          ${SafeHtml.raw(styles)}
        </style>
      </head>
      <body>
        <div class="doc">
          ${brandWatermark(view)}${textWatermark(view)}${runningHeader(view)}${
            hasCover ? renderCover(view) : ''
          }
          <table class="flow">
            <thead>
              <tr>
                <td class="sp-h"></td>
              </tr>
            </thead>
            <tfoot>
              <tr>
                <td class="sp-f"></td>
              </tr>
            </tfoot>
            <tbody>
              <tr>
                <td><div class="page-body">${content}</div></td>
              </tr>
            </tbody>
          </table>
          ${runningFooter(view)}
        </div>
      </body>
    </html>`.toString();
}
