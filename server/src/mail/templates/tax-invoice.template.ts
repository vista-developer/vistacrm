/**
 * The email that carries a tax invoice PDF (plan 22, 5.10). The staff
 * member's own message is the body; the shared document email adds the
 * footer. No link: the PDF is attached.
 */
import { BRAND_NAME } from '../../common/constants';
import { documentEmail } from './quotation.template';

/** The placeholders a tax invoice subject or message may use. */
export type TaxInvoicePlaceholders = {
  number: string;
  company: string;
  name: string;
  sender: string;
};

export const TAX_INVOICE_DEFAULT_SUBJECT =
  'Tax invoice {number} from {company}';
export const TAX_INVOICE_DEFAULT_MESSAGE =
  'Dear {name},\n\nPlease find attached tax invoice {number}.\n\nIf you have any questions, just reply to this email.\n\nKind regards,\n{sender}\n{company}';

/**
 * Fills `{number}`, `{company}`, `{name}` and `{sender}`. An unknown
 * placeholder is left as typed. Values are inserted as they are and never
 * searched again.
 */
export function fillTaxInvoicePlaceholders(
  template: string,
  values: TaxInvoicePlaceholders,
): string {
  return template.replace(
    /\{(number|company|name|sender)\}/g,
    (_whole, key: keyof TaxInvoicePlaceholders) => values[key],
  );
}

export function taxInvoiceEmail(
  subject: string,
  message: string,
  signature: string | null = null,
): { subject: string; text: string; html: string } {
  return documentEmail(subject, message, null, '', BRAND_NAME, signature);
}
