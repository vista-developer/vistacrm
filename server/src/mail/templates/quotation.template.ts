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

/** Plain text and escaped HTML of the staff message. */
export function quotationEmail(
  subject: string,
  message: string,
): { subject: string; text: string; html: string } {
  const text = message.replace(/\r\n/g, '\n');
  const html = text
    .split('\n\n')
    .map(
      (paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`,
    )
    .join('\n');
  return {
    subject,
    text: `${text}\n\n--\n${BRAND_NAME}`,
    html: `${html}\n<p style="color:#666666">${escapeHtml(BRAND_NAME)}</p>`,
  };
}
