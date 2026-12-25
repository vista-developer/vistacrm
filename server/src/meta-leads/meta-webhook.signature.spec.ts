import { createHmac } from 'node:crypto';
import {
  isValidVerifyToken,
  isValidWebhookSignature,
  readSignedRequest,
} from './meta-webhook.signature';

const secret = 'a'.repeat(32);
const raw = Buffer.from('{"object":"page"}', 'utf8');
const sign = (data: Buffer | string, key = secret): string =>
  createHmac('sha256', key).update(data).digest('hex');

describe('webhook signature', () => {
  it('accepts the right signature', () => {
    expect(isValidWebhookSignature(raw, `sha256=${sign(raw)}`, secret)).toBe(
      true,
    );
  });

  it.each([
    ['no header', undefined],
    ['wrong prefix', `sha1=${sign(raw)}`],
    ['wrong length', `sha256=${sign(raw).slice(1)}`],
    ['not hex', `sha256=${'z'.repeat(64)}`],
    [
      'a flipped digit',
      `sha256=${sign(raw).replace(/^./, (c) => (c === '0' ? '1' : '0'))}`,
    ],
    ['another secret', `sha256=${sign(raw, 'b'.repeat(32))}`],
  ])('refuses %s', (_name, header) => {
    expect(isValidWebhookSignature(raw, header, secret)).toBe(false);
  });

  it('refuses a missing body', () => {
    expect(
      isValidWebhookSignature(undefined, `sha256=${sign(raw)}`, secret),
    ).toBe(false);
  });

  it('compares the verify token exactly', () => {
    expect(isValidVerifyToken('abc', 'abc')).toBe(true);
    expect(isValidVerifyToken('abd', 'abc')).toBe(false);
    expect(isValidVerifyToken('abcd', 'abc')).toBe(false);
  });
});

describe('signed request', () => {
  const payload = (data: unknown): string =>
    Buffer.from(JSON.stringify(data)).toString('base64url');
  const make = (data: unknown, key = secret): string => {
    const body = payload(data);
    const sig = createHmac('sha256', key).update(body).digest('base64url');
    return `${sig}.${body}`;
  };

  it('reads the user id of a good request', () => {
    expect(
      readSignedRequest(
        make({ algorithm: 'HMAC-SHA256', user_id: '1234' }),
        secret,
      ),
    ).toBe('1234');
  });

  it('refuses a bad signature, algorithm or shape', () => {
    expect(
      readSignedRequest(
        make({ algorithm: 'HMAC-SHA256', user_id: '1234' }, 'c'.repeat(32)),
        secret,
      ),
    ).toBeNull();
    expect(
      readSignedRequest(make({ algorithm: 'HMAC-SHA1', user_id: '1' }), secret),
    ).toBeNull();
    expect(
      readSignedRequest(
        make({ algorithm: 'HMAC-SHA256', user_id: 'x' }),
        secret,
      ),
    ).toBeNull();
    expect(readSignedRequest('nodot', secret)).toBeNull();
    expect(readSignedRequest('a.b.c', secret)).toBeNull();
  });
});

describe('isValidVerifyToken length handling', () => {
  it('accepts equal tokens and rejects shorter, longer and empty ones', () => {
    expect(isValidVerifyToken('abcdefgh', 'abcdefgh')).toBe(true);
    expect(isValidVerifyToken('abc', 'abcdefgh')).toBe(false);
    expect(isValidVerifyToken('abcdefghi', 'abcdefgh')).toBe(false);
    expect(isValidVerifyToken('', 'abcdefgh')).toBe(false);
  });
});
