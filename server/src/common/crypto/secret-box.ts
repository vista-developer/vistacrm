import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** AES-256-GCM keys are exactly 32 bytes. */
export const SECRET_KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 'v1';

/** Never carries the input, the key or the reason: nothing secret can leak from it. */
export class SecretBoxError extends Error {
  constructor() {
    super('Secret could not be opened');
    this.name = 'SecretBoxError';
  }
}

/**
 * The key from `INTEGRATIONS_ENCRYPTION_KEY`: base64 of exactly 32 bytes.
 * Null when it is anything else.
 */
export function parseEncryptionKey(raw: string): Buffer | null {
  const trimmed = raw.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) return null;
  const key = Buffer.from(trimmed, 'base64');
  return key.length === SECRET_KEY_BYTES ? key : null;
}

/**
 * AES-256-GCM (plan 28, 5.2). `aad` binds the ciphertext to its row
 * (`${companyId}:${table}:${rowId}`), so a value copied to another row does not
 * open. Output: `v1.<iv>.<tag>.<data>`, each part base64url, so the version
 * can change later (key rotation).
 */
export function sealSecret(key: Buffer, plain: string, aad: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv, {
    authTagLength: TAG_BYTES,
  });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    data.toString('base64url'),
  ].join('.');
}

/** Throws `SecretBoxError` (no detail) for any malformed, tampered, misplaced or wrong-key input. */
export function openSecret(key: Buffer, sealed: string, aad: string): string {
  try {
    const parts = sealed.split('.');
    if (parts.length !== 4 || parts[0] !== VERSION) throw new SecretBoxError();
    const iv = Buffer.from(parts[1] ?? '', 'base64url');
    const tag = Buffer.from(parts[2] ?? '', 'base64url');
    const data = Buffer.from(parts[3] ?? '', 'base64url');
    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
      throw new SecretBoxError();
    }
    const decipher = createDecipheriv('aes-256-gcm', key, iv, {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    throw new SecretBoxError();
  }
}
