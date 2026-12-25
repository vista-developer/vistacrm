import {
  endpointHash,
  isAllowedPushEndpoint,
  isValidP256dh,
  isValidPushAuth,
  vapidKeyId,
} from './push-endpoint';

describe('isAllowedPushEndpoint', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://db5p.notify.windows.com/?token=abc',
    'https://web.push.apple.com/abc',
    'https://api.push.apple.com/3/device/abc',
    'https://fcm.googleapis.com:443/fcm/send/abc',
  ])('allows %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    ['http, not https', 'http://fcm.googleapis.com/fcm/send/abc'],
    ['another port', 'https://fcm.googleapis.com:8443/x'],
    ['userinfo', 'https://user:pw@fcm.googleapis.com/x'],
    ['an IPv4 literal', 'https://10.0.0.1/x'],
    ['an IPv6 literal', 'https://[::1]/x'],
    ['localhost', 'https://localhost/x'],
    ['a lookalike host', 'https://fcm.googleapis.com.evil.test/x'],
    ['a lookalike prefix', 'https://evilfcm.googleapis.com/x'],
    ['a bare suffix host', 'https://push.apple.com/x'],
    ['not a URL', 'not a url'],
    ['empty', ''],
  ])('refuses %s', (_name, endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  });

  it('refuses more than 1000 characters', () => {
    const long = `https://fcm.googleapis.com/${'a'.repeat(1000)}`;
    expect(isAllowedPushEndpoint(long)).toBe(false);
  });
});

describe('push key checks', () => {
  const point = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]);

  it('accepts a 65-byte point that starts with 0x04', () => {
    expect(isValidP256dh(point.toString('base64url'))).toBe(true);
  });

  it('refuses a wrong first byte, wrong length or bad characters', () => {
    expect(
      isValidP256dh(
        Buffer.concat([Buffer.from([2]), Buffer.alloc(64)]).toString(
          'base64url',
        ),
      ),
    ).toBe(false);
    expect(isValidP256dh(Buffer.alloc(33, 4).toString('base64url'))).toBe(
      false,
    );
    expect(isValidP256dh('not base64 !!')).toBe(false);
  });

  it('accepts a 16-byte auth secret only', () => {
    expect(isValidPushAuth(Buffer.alloc(16, 3).toString('base64url'))).toBe(
      true,
    );
    expect(isValidPushAuth(Buffer.alloc(15, 3).toString('base64url'))).toBe(
      false,
    );
  });
});

describe('hashes', () => {
  it('endpointHash is stable 64-char hex', () => {
    const hash = endpointHash('https://fcm.googleapis.com/x');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(endpointHash('https://fcm.googleapis.com/x')).toBe(hash);
    expect(endpointHash('https://fcm.googleapis.com/y')).not.toBe(hash);
  });

  it('vapidKeyId is stable 16-char hex that changes with the key', () => {
    const id = vapidKeyId('key-one');
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    expect(vapidKeyId('key-one')).toBe(id);
    expect(vapidKeyId('key-two')).not.toBe(id);
  });
});
