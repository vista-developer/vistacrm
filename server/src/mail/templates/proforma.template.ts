/**
 * The email that carries a proforma invoice PDF (plan 20, 5.5). The staff
 * member's own message is the body; the shared document email adds the button
 * and the footer.
 */
import { BRAND_NAME } from '../../common/constants';
import { documentEmail } from './quotation.template';

/** The placeholders a proforma subject or message may use. */
export type ProformaPlaceholders = {
  number: string;
  company: string;
  name: string;
  period: string;
  dueDate: string;
  sender: string;
};

/**
 * Fills `{number}`, `{company}`, `{name}`, `{period}`, `{dueDate}` and
 * `{sender}`. An unknown placeholder is left as typed. Values are inserted as
 * they are and never searched again.
 */
export function fillProformaPlaceholders(
  template: string,
  values: ProformaPlaceholders,
): string {
  return template.replace(
    /\{(number|company|name|period|dueDate|sender)\}/g,
    (_whole, key: keyof ProformaPlaceholders) => values[key],
  );
}

/** "View and pay", or "View proforma" when online payment is off for the link. */
export function proformaEmail(
  subject: string,
  message: string,
  link: string | null = null,
  payOnline = false,
  signature: string | null = null,
): { subject: string; text: string; html: string } {
  return documentEmail(
    subject,
    message,
    link,
    payOnline ? 'View and pay' : 'View proforma',
    BRAND_NAME,
    signature,
  );
}
