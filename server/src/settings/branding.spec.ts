import { parseBrandingSetting } from './branding';

const IMAGE_ID = '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01';

describe('parseBrandingSetting', () => {
  it('accepts a null logo and a logo that points at an image', () => {
    expect(parseBrandingSetting({ logo: null })).toEqual({ logo: null });
    expect(parseBrandingSetting({ logo: { imageId: IMAGE_ID } })).toEqual({
      logo: { imageId: IMAGE_ID },
    });
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['no logo key', {}],
    ['a string logo', { logo: 'x' }],
    ['an empty logo', { logo: {} }],
    ['a numeric image id', { logo: { imageId: 5 } }],
    ['an image id that is not a uuid', { logo: { imageId: 'abc' } }],
    ['an upper-case uuid', { logo: { imageId: IMAGE_ID.toUpperCase() } }],
    [
      'the pre-19a shape with a storage key',
      {
        logo: {
          storageKey: 'branding/c/logo/a.png',
          contentType: 'image/png',
          byteSize: 1000,
          width: 320,
          height: 120,
          uploadedAt: '2026-12-19T10:00:00.000Z',
        },
      },
    ],
  ])('refuses %s', (_name, value) => {
    expect(parseBrandingSetting(value)).toBeNull();
  });
});
