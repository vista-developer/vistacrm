/**
 * The block that fills the signature slot of an online-signed copy (plan 19b,
 * 5.6). Everything typed by the client is escaped by the `html` tag; the
 * drawing is an inline SVG whose path is built from validated integers only
 * (`strokesPath`). No link, no script, no remote URL: the document's own
 * content security policy would refuse them anyway.
 */
import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH } from '../common/constants';
import { html, SafeHtml } from './safe-html';

export type SignedBlockInput = {
  name: string;
  jobTitle: string | null;
  /** "21 Dec 2026, 14:05 (Asia/Dubai)", made by the caller in company time. */
  signedAtText: string;
  ipAddress: string | null;
  signatureId: string;
  /** SHA-256 of the PDF as sent. */
  pdfSha256: string;
  statement: string;
  /** From `strokesPath`: digits, spaces, M and L only. */
  path: string;
};

// The blank lines of the paper form go away once the signed block is in.
const STYLES = SafeHtml.raw(
  '<style>.signature .sig-grid{display:none}' +
    '.signed{border:0.3mm solid #444444;padding:4mm;margin-top:4mm;break-inside:avoid;font-size:9pt}' +
    '.signed .stmt{margin:0 0 3mm}' +
    '.signed svg{display:block;width:70mm;height:23.3mm;border-bottom:0.3mm solid #444444;margin:2mm 0}' +
    '.signed dl{margin:0;display:grid;grid-template-columns:34mm 1fr;gap:1mm 3mm}' +
    '.signed dt{color:#555555}' +
    '.signed dd{margin:0;overflow-wrap:anywhere}' +
    '</style>',
);

export function signedBlock(input: SignedBlockInput): SafeHtml {
  return html`${STYLES}
    <div class="signed">
      <p class="stmt">${input.statement}</p>
      <svg
        viewBox="0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}"
        role="img"
        aria-label="Signature"
      >
        <path
          d="${input.path}"
          fill="none"
          stroke="#111111"
          stroke-width="3"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <dl>
        <dt>Signed by</dt>
        <dd>${input.name}</dd>
        ${
          input.jobTitle === null
            ? ''
            : html`<dt>Job title</dt>
                <dd>${input.jobTitle}</dd>`
        }
        <dt>Date and time</dt>
        <dd>${input.signedAtText}</dd>
        ${
          input.ipAddress === null
            ? ''
            : html`<dt>IP address</dt>
                <dd>${input.ipAddress}</dd>`
        }
        <dt>Signature ID</dt>
        <dd>${input.signatureId}</dd>
        <dt>Digest of the PDF as sent</dt>
        <dd>${input.pdfSha256}</dd>
      </dl>
    </div>`;
}
