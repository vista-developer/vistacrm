/**
 * The email that carries a quotation PDF (plan 19, 5.5). The staff member's
 * own message is the body: plain text as written, escaped HTML with the line
 * breaks kept. Nothing else about the customer enters the email.
 */
import { BRAND_NAME } from '../../common/constants';

/** The placeholders a subject or message may use (plan 19, section 3). */
export type QuotationPlaceholders = {
  number: string;
  company: string;
  name: string;
  validUntil: string;
  sender: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Fills `{number}`, `{company}`, `{name}`, `{validUntil}` and `{sender}`. An
 * unknown placeholder is left as typed. Values are inserted as they are and
 * never searched again, so a value that contains `{name}` stays as it is.
 */
export function fillPlaceholders(
  template: string,
  values: QuotationPlaceholders,
): string {
  return template.replace(
    /\{(number|company|name|validUntil|sender)\}/g,
    (_whole, key: keyof QuotationPlaceholders) => values[key],
  );
}

const LINK_LABEL = 'View and accept';

/**
 * Plain text and escaped HTML of a staff message that carries a document
 * (plan 19, 5.5; plan 20, 5.5). With a link (plan 19b) a button with the given
 * label and the plain URL follow the message, in both parts. The footer line
 * is the product name unless the caller names another. The sender's own
 * signature (plan 28d, 5.9) follows the message: as written in the text part,
 * escaped with its line breaks in the HTML part.
 */
export function documentEmail(
  subject: string,
  message: string,
  link: string | null,
  label: string,
  footer: string = BRAND_NAME,
  signature: string | null = null,
): { subject: string; text: string; html: string } {
  const text = message.replace(/\r\n/g, '\n');
  const html = text
    .split('\n\n')
    .map(
      (paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`,
    )
    .join('\n');
  const textSignature = signature === null ? '' : `\n\n${signature}`;
  const htmlSignature =
    signature === null
      ? ''
      : `\n<p>${escapeHtml(signature).replace(/\n/g, '<br>')}</p>`;
  const textLink = link === null ? '' : `\n\n${label}: ${link}`;
  const htmlLink =
    link === null
      ? ''
      : `\n<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:6px">${label}</a></p>\n<p style="color:#666666;font-size:12px">Or open this address: ${escapeHtml(link)}</p>`;
  return {
    subject,
    text: `${text}${textSignature}${textLink}\n\n--\n${footer}`,
    html: `${html}${htmlSignature}${htmlLink}\n<p style="color:#666666">${escapeHtml(footer)}</p>`,
  };
}

/** The quotation email: the same message with the quotation's button labels. */
export function quotationEmail(
  subject: string,
  message: string,
  link: string | null = null,
  signature: string | null = null,
): { subject: string; text: string; html: string } {
  return documentEmail(
    subject,
    message,
    link,
    LINK_LABEL,
    BRAND_NAME,
    signature,
  );
}
