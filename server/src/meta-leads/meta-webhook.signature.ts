import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const HEX64 = /^[0-9a-f]{64}$/i;

function sha256(text: string): Buffer {
  return createHash('sha256').update(text, 'utf8').digest();
}

function sameBytes(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** `X-Hub-Signature-256: sha256=<hex>` over the raw bytes. Nothing is parsed before this. */
export function isValidWebhookSignature(
  raw: Buffer | undefined,
  header: string | undefined,
  appSecret: string,
): boolean {
  if (raw === undefined || header === undefined) return false;
  if (!header.startsWith('sha256=')) return false;
  const given = header.slice('sha256='.length);
  if (!HEX64.test(given)) return false;
  const expected = createHmac('sha256', appSecret).update(raw).digest();
  return sameBytes(expected, Buffer.from(given, 'hex'));
}

/** The verify token of the GET handshake, compared without leaking its length early. */
export function isValidVerifyToken(given: string, expected: string): boolean {
  // Equal-length digests, so no early return on length.
  return timingSafeEqual(sha256(given), sha256(expected));
}

/**
 * `signed_request = <sig>.<payload>` (deauthorize and data deletion): `sig` must
 * be HMAC-SHA256 of the payload text with the app secret. Returns the app-scoped
 * user id, or null for anything else.
 */
export function readSignedRequest(
  signedRequest: string,
  appSecret: string,
): string | null {
  const parts = signedRequest.split('.');
  if (parts.length !== 2) return null;
  const [sig, payload] = parts as [string, string];
  if (sig === '' || payload === '') return null;
  const expected = createHmac('sha256', appSecret).update(payload).digest();
  if (!sameBytes(expected, Buffer.from(sig, 'base64url'))) return null;
  try {
    const data: unknown = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    );
    if (typeof data !== 'object' || data === null) return null;
    const { algorithm, user_id: userId } = data as Record<string, unknown>;
    if (algorithm !== 'HMAC-SHA256') return null;
    return typeof userId === 'string' && /^\d{1,32}$/.test(userId)
      ? userId
      : null;
  } catch {
    return null;
  }
}
