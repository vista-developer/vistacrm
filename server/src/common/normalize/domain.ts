import { FREE_MAIL_DOMAINS } from '../constants';

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const LABEL = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const HOSTNAME_MAX = 253;
const LABEL_MAX = 63;

/**
 * Website or domain input to a bare lowercase hostname without `www.`, or null
 * when it is not a usable public domain (IP, localhost, no dot, bad label).
 * Subdomains are kept.
 */
export function normalizeDomain(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (raw === '' || /\s/.test(raw)) return null;
  if (SCHEME.test(raw) && !/^https?:\/\//.test(raw)) return null;
  // Scheme-less input with an @ before any path is an email, not a website.
  if (!SCHEME.test(raw) && /^[^/?#]*@/.test(raw)) return null;
  let hostname: string;
  try {
    const url = new URL(SCHEME.test(raw) ? raw : `http://${raw}`);
    if (url.username !== '' || url.password !== '') return null;
    hostname = url.hostname;
  } catch {
    return null;
  }
  if (hostname.endsWith('.')) hostname = hostname.slice(0, -1);
  while (hostname.startsWith('www.')) hostname = hostname.slice(4);
  if (hostname === '' || hostname.length > HOSTNAME_MAX) return null;
  if (hostname === 'localhost' || hostname.includes(':')) return null;
  if (IPV4.test(hostname)) return null;
  const labels = hostname.split('.');
  if (labels.length < 2) return null;
  for (const label of labels) {
    if (label.length === 0 || label.length > LABEL_MAX) return null;
    if (!LABEL.test(label)) return null;
  }
  const tld = labels[labels.length - 1] ?? '';
  if (/^\d+$/.test(tld)) return null;
  return hostname;
}

export function isFreeMailDomain(domain: string): boolean {
  return FREE_MAIL_DOMAINS.includes(domain);
}

/** Domain value used for uniqueness and matching; null for free-mail domains. */
export function uniqueDomainOf(domain: string): string | null {
  return isFreeMailDomain(domain) ? null : domain;
}
