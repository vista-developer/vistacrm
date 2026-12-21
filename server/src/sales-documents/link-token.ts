/**
 * The token of an online document link (plan 19b, 5.1; plan 20, 5.10). Pure:
 * nothing here reads the database or the clock.
 *
 * `token = base64url(link id, 16 bytes) + "." + base64url(HMAC-SHA256(secret,
 * label + link id))`. The label is per document kind, so a quotation token
 * fails the signature check on the proforma route and the other way round,
 * before any database read. The token is never stored, so a leaked database or
 * backup opens nothing, and staff can still copy the link again.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

/** One label per document kind. */
export const QUOTATION_LINK_LABEL = 'quotation-link:v1:';
export const PROFORMA_LINK_LABEL = 'proforma-link:v1:';

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/;
const UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function signature(linkId: string, secret: string, label: string): string {
  return createHmac('sha256', secret)
    .update(`${label}${linkId}`)
    .digest('base64url');
}

/** The token of a link id (a lowercase UUID). */
export function makeLinkToken(
  linkId: string,
  secret: string,
  label: string,
): string {
  if (!UUID_SHAPE.test(linkId)) throw new TypeError('Not a link id');
  const id = Buffer.from(linkId.replace(/-/g, ''), 'hex').toString('base64url');
  return `${id}.${signature(linkId, secret, label)}`;
}

function uuidOf(bytes: Buffer): string {
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

/**
 * The link id inside a token, or null. Shape first, then the HMAC compared in
 * constant time; a token that fails never reaches the database. Only the one
 * canonical spelling of a token is accepted.
 */
export function readLinkToken(
  token: unknown,
  secret: string,
  label: string,
): string | null {
  if (typeof token !== 'string' || !TOKEN_SHAPE.test(token)) return null;
  const [idPart = '', sigPart = ''] = token.split('.');
  const bytes = Buffer.from(idPart, 'base64url');
  if (bytes.length !== 16 || bytes.toString('base64url') !== idPart) {
    return null;
  }
  const linkId = uuidOf(bytes);
  const expected = Buffer.from(signature(linkId, secret, label), 'utf8');
  const given = Buffer.from(sigPart, 'utf8');
  if (expected.length !== given.length) return null;
  return timingSafeEqual(expected, given) ? linkId : null;
}
