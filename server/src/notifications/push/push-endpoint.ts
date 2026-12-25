import { createHash } from 'node:crypto';
import {
  PUSH_ENDPOINT_HOSTS,
  PUSH_ENDPOINT_MAX_LENGTH,
} from '../../common/constants';

const HTTPS_PORT = '443';
const P256DH_BYTES = 65;
const UNCOMPRESSED_POINT_PREFIX = 0x04;
const AUTH_BYTES = 16;
const KEY_ID_LENGTH = 16;
const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

function hostAllowed(hostname: string): boolean {
  return PUSH_ENDPOINT_HOSTS.some((entry) =>
    entry.startsWith('.') ? hostname.endsWith(entry) : hostname === entry,
  );
}

/**
 * The SSRF allowlist (plan 28c, 4.3): the server only ever POSTs to a known
 * push service. https only, port 443 or none, no userinfo, a host on the list
 * (suffix match on a dot boundary, so `fcm.googleapis.com.evil.test` fails).
 */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length === 0 || endpoint.length > PUSH_ENDPOINT_MAX_LENGTH) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username !== '' || url.password !== '') return false;
  if (url.port !== '' && url.port !== HTTPS_PORT) return false;
  return hostAllowed(url.hostname);
}

function decode(value: string): Buffer | null {
  if (!BASE64URL.test(value)) return null;
  return Buffer.from(value, 'base64url');
}

/** True when the key decodes to an uncompressed P-256 point (65 bytes, 0x04). */
export function isValidP256dh(value: string): boolean {
  const bytes = decode(value);
  return (
    bytes !== null &&
    bytes.length === P256DH_BYTES &&
    bytes[0] === UNCOMPRESSED_POINT_PREFIX
  );
}

/** True when the auth secret decodes to 16 bytes. */
export function isValidPushAuth(value: string): boolean {
  const bytes = decode(value);
  return bytes !== null && bytes.length === AUTH_BYTES;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** The unique key of a device, and how a browser recognises itself. */
export function endpointHash(endpoint: string): string {
  return sha256Hex(endpoint);
}

/** First 16 hex characters of sha256(VAPID public key). */
export function vapidKeyId(publicKey: string): string {
  return sha256Hex(publicKey).slice(0, KEY_ID_LENGTH);
}
