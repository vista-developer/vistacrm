import { parseBrandingSetting } from './branding';

const logo = {
  storageKey: 'branding/c/logo/a.png',
  contentType: 'image/png',
  byteSize: 1000,
  width: 320,
  height: 120,
  uploadedAt: '2026-12-19T10:00:00.000Z',
};

describe('parseBrandingSetting', () => {
  it('accepts a null logo and a full logo', () => {
    expect(parseBrandingSetting({ logo: null })).toEqual({ logo: null });
    expect(parseBrandingSetting({ logo })).toEqual({ logo });
    expect(
      parseBrandingSetting({ logo: { ...logo, contentType: 'image/jpeg' } }),
    ).not.toBeNull();
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['no logo key', {}],
    ['a string logo', { logo: 'x' }],
    ['an empty storage key', { logo: { ...logo, storageKey: '' } }],
    ['webp', { logo: { ...logo, contentType: 'image/webp' } }],
    ['svg', { logo: { ...logo, contentType: 'image/svg+xml' } }],
    ['zero bytes', { logo: { ...logo, byteSize: 0 } }],
    ['over 1 MB', { logo: { ...logo, byteSize: 1024 * 1024 + 1 } }],
    ['a fractional width', { logo: { ...logo, width: 10.5 } }],
    ['width over 4000', { logo: { ...logo, width: 4001 } }],
    ['height over 4000', { logo: { ...logo, height: 4001 } }],
    ['zero height', { logo: { ...logo, height: 0 } }],
    ['a bad date', { logo: { ...logo, uploadedAt: 'yesterday' } }],
    ['a missing date', { logo: { ...logo, uploadedAt: undefined } }],
  ])('refuses %s', (_name, value) => {
    expect(parseBrandingSetting(value)).toBeNull();
  });

  it('accepts the exact limits', () => {
    expect(
      parseBrandingSetting({
        logo: { ...logo, byteSize: 1024 * 1024, width: 4000, height: 4000 },
      }),
    ).not.toBeNull();
  });
});
