import { randomBytes } from 'node:crypto';
import {
  SecretBoxError,
  openSecret,
  parseEncryptionKey,
  sealSecret,
} from './secret-box';

const key = randomBytes(32);
const aad = 'company-1:MetaPage:row-1';

describe('secret box', () => {
  it('opens what it sealed', () => {
    expect(openSecret(key, sealSecret(key, 'EAAB-token', aad), aad)).toBe(
      'EAAB-token',
    );
  });

  it('uses a new IV each time and never shows the text', () => {
    const a = sealSecret(key, 'same', aad);
    const b = sealSecret(key, 'same', aad);
    expect(a).not.toBe(b);
    expect(a.startsWith('v1.')).toBe(true);
    expect(a).not.toContain('same');
  });

  it('refuses another row, a tampered tag, another key and junk', () => {
    const sealed = sealSecret(key, 'secret', aad);
    expect(() => openSecret(key, sealed, 'other')).toThrow(SecretBoxError);
    const parts = sealed.split('.');
    const tag = Buffer.from(parts[2] ?? '', 'base64url');
    tag[0] = (tag[0] ?? 0) ^ 1;
    parts[2] = tag.toString('base64url');
    expect(() => openSecret(key, parts.join('.'), aad)).toThrow(SecretBoxError);
    expect(() => openSecret(randomBytes(32), sealed, aad)).toThrow(
      SecretBoxError,
    );
    expect(() => openSecret(key, 'not-a-secret', aad)).toThrow(SecretBoxError);
  });

  it('does not echo the input in the error', () => {
    try {
      openSecret(key, 'v1.AAAA.BBBB.top-secret-value', aad);
      throw new Error('should not open');
    } catch (error) {
      expect((error as Error).message).not.toContain('top-secret-value');
    }
  });

  it('reads a base64 key of exactly 32 bytes only', () => {
    expect(parseEncryptionKey(key.toString('base64'))?.length).toBe(32);
    expect(parseEncryptionKey(randomBytes(16).toString('base64'))).toBeNull();
    expect(parseEncryptionKey('not base64!')).toBeNull();
  });
});
