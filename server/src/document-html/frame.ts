/**
 * The page frame (plan 19a, 5.4): the cover with the swoosh artwork, the
 * running header and footer, the brand watermark and the DRAFT or PREVIEW
 * mark. All drawing is our own markup; no user SVG, no links, no scripts.
 */
import { brandImageToken } from './assets';
import { assertColor } from './colors';
import { slashDate } from './format';
import { internationalPhone } from './phone';
import { html, SafeHtml } from './safe-html';
import type { DocumentView } from './types';

const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });

/** "AE" as "United Arab Emirates"; any other text as it came. */
export function countryName(value: string): string {
  if (!/^[A-Za-z]{2}$/.test(value)) return value;
  try {
    return countryNames.of(value.toUpperCase()) ?? value;
  } catch {
    return value;
  }
}

function img(className: string, imageId: string | null): SafeHtml {
  if (imageId === null) return SafeHtml.raw('');
  return html`<img
    class="${className}"
    src="${brandImageToken(imageId)}"
    alt=""
  />`;
}

// Small icons in the accent colour, drawn by us.
const ICON_PHONE = html`<svg viewBox="0 0 16 16" aria-hidden="true">
  <path
    d="M3.2 1.5h2.6l1 3.2-1.6 1.2a8.6 8.6 0 0 0 4.9 4.9l1.2-1.6 3.2 1v2.6a1.4 1.4 0 0 1-1.5 1.4A12.5 12.5 0 0 1 1.8 3 1.4 1.4 0 0 1 3.2 1.5z"
  />
</svg>`;
const ICON_MOBILE = html`<svg viewBox="0 0 16 16" aria-hidden="true">
  <path
    d="M5 1h6a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 11 15H5a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 5 1zm0 2v9h6V3zm3 10.2a.7.7 0 1 0 0-1.4.7.7 0 0 0 0 1.4z"
  />
</svg>`;
const ICON_MAIL = html`<svg viewBox="0 0 16 16" aria-hidden="true">
  <path
    d="M1.5 3h13A.5.5 0 0 1 15 3.5v9a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5v-9A.5.5 0 0 1 1.5 3zm1 1.6V12h11V4.6L8 9.2z"
  />
</svg>`;
const ICON_WEB = html`<svg viewBox="0 0 16 16" aria-hidden="true">
  <path
    d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm0 1.5c.8 0 1.8 1.5 2.2 3.5H5.8C6.2 4 7.2 2.5 8 2.5zM5.6 7.5h4.8a15 15 0 0 1 0 1H5.6a15 15 0 0 1 0-1zm-.2 2.5h5.2C10.2 12 9 13.5 8 13.5S5.8 12 5.4 10zM3.3 6a5.5 5.5 0 0 1 2-2.4C5 4.2 4.8 5 4.7 6zm0 4h1.4c.1 1 .3 1.8.6 2.4A5.5 5.5 0 0 1 3.3 10zm9.4-4h-1.4c-.1-1-.3-1.8-.6-2.4a5.5 5.5 0 0 1 2 2.4zm0 4a5.5 5.5 0 0 1-2 2.4c.3-.6.5-1.4.6-2.4z"
  />
</svg>`;
const ICON_PIN = html`<svg viewBox="0 0 16 16" aria-hidden="true">
  <path
    d="M8 1a5 5 0 0 0-5 5c0 3.6 5 9 5 9s5-5.4 5-9a5 5 0 0 0-5-5zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"
  />
</svg>`;

function contactItem(icon: SafeHtml, text: SafeHtml | string): SafeHtml {
  return html`<div class="item">${icon}<span>${text}</span></div>`;
}

function contactColumn(items: SafeHtml[], className = 'col'): SafeHtml[] {
  return items.length === 0
    ? []
    : [html`<div class="${className}">${items}</div>`];
}

/** At most this many address lines keep their own line; more run together. */
const ADDRESS_LINES_APART = 3;
/** Characters that surely fit on one line of the address column. */
const ADDRESS_LINE_CHARS = 56;

/** The tallest column in lines, so the page number can stand above it. */
export function footerContactLines(view: DocumentView): number {
  const { seller } = view;
  const phones =
    (seller.phone === null ? 0 : 1) + seller.additionalPhones.length;
  const online =
    (seller.email === null ? 0 : 1) + (seller.website === null ? 0 : 1);
  const lines = seller.addressLines;
  const printed =
    lines.length <= ADDRESS_LINES_APART ? lines : [lines.join(', ')];
  const address = printed.reduce(
    (sum, line) =>
      sum + Math.max(1, Math.ceil(line.length / ADDRESS_LINE_CHARS)),
    0,
  );
  return Math.max(phones, online, address);
}

/**
 * Three columns: phones, then email and website, then the address. A missing
 * detail leaves nothing behind, and a column with nothing in it is left out.
 */
function footerContact(view: DocumentView): SafeHtml {
  const { seller } = view;
  const phones = [seller.phone, ...seller.additionalPhones].filter(
    (phone): phone is string => phone !== null,
  );
  const lines = seller.addressLines;
  const address: SafeHtml | string =
    lines.length <= ADDRESS_LINES_APART
      ? html`${lines.map((line, i) => html`${i === 0 ? '' : SafeHtml.raw('<br>')}${line}`)}`
      : lines.join(', ');
  const columns = [
    ...contactColumn(
      phones.map((phone, i) =>
        contactItem(
          i === 0 ? ICON_PHONE : ICON_MOBILE,
          internationalPhone(phone),
        ),
      ),
    ),
    ...contactColumn([
      ...(seller.email === null ? [] : [contactItem(ICON_MAIL, seller.email)]),
      ...(seller.website === null
        ? []
        : [contactItem(ICON_WEB, seller.website)]),
    ]),
    ...contactColumn(
      lines.length === 0 ? [] : [contactItem(ICON_PIN, address)],
      'col wide',
    ),
  ];
  return columns.length === 0
    ? SafeHtml.raw('')
    : html`<div class="contact">${columns}</div>`;
}

export function runningHeader(view: DocumentView): SafeHtml {
  return html`<div class="run-header">
    ${img('logo', view.images.logo)}${img('qr', view.images.qrCode)}
  </div>`;
}

export function runningFooter(view: DocumentView): SafeHtml {
  return html`<div class="run-footer">
    ${footerContact(view)}${img('strip', view.images.footerStrip)}
  </div>`;
}

export function brandWatermark(view: DocumentView): SafeHtml {
  return img('wm-image', view.images.watermark);
}

export function textWatermark(view: DocumentView): SafeHtml {
  return view.watermark === null
    ? SafeHtml.raw('')
    : html`<div class="wm-text">${view.watermark}</div>`;
}

/**
 * The swoosh: a white shape under the photo's curved lower edge and a band in
 * a gradient from the primary to the accent colour. The gradient id is fixed,
 * which is safe because the document has one cover.
 */
function swoosh(primary: string, accent: string): SafeHtml {
  const p = assertColor(primary);
  const a = assertColor(accent);
  return SafeHtml.raw(
    '<svg class="swoosh" viewBox="0 0 210 297" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="swoosh-grad" x1="0" y1="0" x2="1" y2="0">' +
      `<stop offset="0" stop-color="${p}"/><stop offset="0.55" stop-color="${p}"/>` +
      `<stop offset="1" stop-color="${a}"/></linearGradient>` +
      '<linearGradient id="swoosh-grad2" x1="0" y1="0" x2="1" y2="0">' +
      `<stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${p}"/></linearGradient></defs>` +
      '<path d="M0 150 C60 172 135 112 210 134 L210 297 L0 297 Z" fill="#ffffff"/>' +
      '<path d="M0 146 C60 168 135 108 210 130 L210 140 C135 118 60 178 0 158 Z" fill="url(#swoosh-grad)"/>' +
      '<path d="M0 158 C60 178 135 118 210 140 L210 143 C135 122 60 182 0 161 Z" fill="url(#swoosh-grad2)" opacity="0.85"/>' +
      '<rect x="0" y="291" width="210" height="6" fill="url(#swoosh-grad)"/>' +
      '</svg>',
  );
}

export function renderCover(view: DocumentView): SafeHtml {
  const { client } = view;
  const place = [
    client.city,
    client.country === null ? null : countryName(client.country),
  ]
    .filter((part): part is string => part !== null && part !== '')
    .join(', ');
  const reference =
    view.version > 1 ? `${view.number} (Version ${view.version})` : view.number;
  return html`<div class="cover">
    ${
      view.images.cover === null
        ? html`<div class="photo-fallback"></div>`
        : img('photo', view.images.cover)
    }${swoosh(view.theme.primaryColor, view.theme.accentColor)}${
      view.images.logo === null
        ? ''
        : html`<div class="chip left">${img('logo', view.images.logo)}</div>`
    }${
      view.images.qrCode === null
        ? ''
        : html`<div class="chip right">${img('qr', view.images.qrCode)}</div>`
    }
    <div class="details">
      <p class="label">${view.cover.submittedToLabel}</p>
      <p class="client">${client.name}</p>
      ${place === '' ? '' : html`<p class="place">${place}</p>`}
      <p class="meta"><strong>Date:</strong> ${slashDate(view.issuedOn)}</p>
      <p class="meta"><strong>Reference:</strong> ${reference}</p>
      ${
        view.fields.serviceTitle === null || view.fields.serviceTitle === ''
          ? ''
          : html`<p class="service">
              ${view.cover.serviceLabel} ${view.fields.serviceTitle}
            </p>`
      }
    </div>
  </div>`;
}
