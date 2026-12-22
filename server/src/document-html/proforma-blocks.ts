/**
 * The proforma-only parts of a document (plan 20, 5.6): the heading with the
 * "not a tax invoice" notice and the "bill to" block, and the "how to pay"
 * block. Only used when the view carries them; quotations never do. Every
 * interpolation goes through the `html` tag.
 */
import { internationalPhone } from './phone';
import { html, SafeHtml } from './safe-html';
import type { DocumentView } from './types';

export function renderHeading(view: DocumentView): SafeHtml {
  const heading = view.heading;
  if (heading === undefined) return SafeHtml.raw('');
  const { billTo } = heading;
  return html`<section class="doc-head">
    <h1 class="doc-title">${heading.title}</h1>
    <p class="doc-notice">${heading.notice}</p>
    <div class="doc-cols">
      <div class="doc-facts">
        ${heading.facts.map(
          (fact) =>
            html`<div class="fact">
              <span class="k">${fact.label}</span
              ><span class="v">${fact.value}</span>
            </div>`,
        )}
      </div>
      <div class="doc-bill">
        <div class="k">Bill to</div>
        <div class="bill-name">${billTo.name}</div>
        ${
          billTo.attention === null
            ? ''
            : html`<div>Attn: ${billTo.attention}</div>`
        }${billTo.addressLines.map((line) => html`<div>${line}</div>`)}${
          billTo.trn === null ? '' : html`<div>TRN: ${billTo.trn}</div>`
        }
      </div>
    </div>
  </section>`;
}

export function renderPayment(view: DocumentView): SafeHtml {
  const payment = view.payment;
  if (payment === undefined) return SafeHtml.raw('');
  const { bank } = payment;
  const contact = [
    view.seller.email,
    ...(view.seller.phone === null
      ? []
      : [internationalPhone(view.seller.phone)]),
  ].filter((entry): entry is string => entry !== null);
  return html`<section class="sec pay">
    <h2 class="sec-title">${bank === null ? 'How to pay' : 'Bank details'}</h2>
    ${
      bank === null
        ? contact.length === 0
          ? ''
          : html`<p class="pay-line">
              To pay, contact us: ${contact.join(', ')}
            </p>`
        : html`<table class="bank">
            <tbody>
              <tr>
                <td class="k">Account name</td>
                <td>${bank.accountName}</td>
              </tr>
              <tr>
                <td class="k">Bank</td>
                <td>${bank.bankName}</td>
              </tr>
              ${
                bank.branch === null
                  ? ''
                  : html`<tr>
                      <td class="k">Branch</td>
                      <td>${bank.branch}</td>
                    </tr>`
              }
              ${
                bank.accountNumber === null
                  ? ''
                  : html`<tr>
                      <td class="k">Account number</td>
                      <td>${bank.accountNumber}</td>
                    </tr>`
              }
              <tr>
                <td class="k">IBAN</td>
                <td>${bank.iban}</td>
              </tr>
              ${
                bank.swift === null
                  ? ''
                  : html`<tr>
                      <td class="k">SWIFT</td>
                      <td>${bank.swift}</td>
                    </tr>`
              }
            </tbody>
          </table>`
    }
    <p class="pay-line">Use ${payment.reference} as the payment reference.</p>
    ${payment.note === null ? '' : html`<p class="pay-note">${payment.note}</p>`}
  </section>`;
}

/** Extra rules, appended to the stylesheet only for a proforma. */
export const PROFORMA_CSS = `
/* the proforma heading and payment block */
.doc-head { margin: 0 0 6mm; }
.doc-title { font-size: 20pt; font-weight: 700; color: var(--brand-primary); margin: 0 0 1mm; }
.doc-notice { font-size: 9.5pt; font-weight: 700; color: #555555; margin: 0 0 4mm; }
.doc-cols { display: flex; gap: 10mm; align-items: flex-start; }
.doc-facts { flex: 1; min-width: 0; }
.doc-facts .fact { display: flex; gap: 3mm; padding: 0.9mm 0; border-bottom: 0.2mm solid #D9DEDB; }
.doc-facts .k { flex: none; width: 34mm; color: #555555; }
.doc-facts .v { overflow-wrap: anywhere; font-weight: 700; }
.doc-bill { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.doc-bill .k { color: var(--brand-accent); font-weight: 700; margin-bottom: 1mm; }
.doc-bill .bill-name { font-weight: 700; }
.pay { break-inside: avoid; }
table.bank { border-collapse: collapse; margin: 0 0 3mm; }
table.bank td { padding: 1mm 4mm 1mm 0; vertical-align: top; overflow-wrap: anywhere; }
table.bank td.k { color: #555555; width: 34mm; }
.pay-line { margin: 0 0 2mm; font-weight: 700; }
.pay-note { margin: 0 0 2mm; white-space: pre-line; overflow-wrap: anywhere; }
`;
