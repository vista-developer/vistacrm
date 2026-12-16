/** Links for the contact buttons. Only digits or encoded text go into them; nothing is built from raw text. */

function digitsOf(value: string): string {
  return value.replace(/\D/g, "");
}

/** `tel:` link from an E.164 number ("+971…"). */
export function telHref(e164: string): string {
  return `tel:+${digitsOf(e164)}`;
}

/** `https://wa.me/<digits>`: WhatsApp wants the number without the plus sign. */
export function whatsappHref(e164: string): string {
  return `https://wa.me/${digitsOf(e164)}`;
}

export function mailtoHref(email: string): string {
  return `mailto:${encodeURIComponent(email.trim()).replace(/%40/g, "@")}`;
}
