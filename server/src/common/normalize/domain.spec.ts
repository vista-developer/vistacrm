import { normalizeDomain } from './domain';

describe('normalizeDomain', () => {
  it('normalizes normal URLs and bare domains', () => {
    expect(normalizeDomain('https://www.Acme.com/about?x=1')).toBe('acme.com');
    expect(normalizeDomain('acme.ae')).toBe('acme.ae');
    expect(normalizeDomain('http://shop.acme.com')).toBe('shop.acme.com');
  });

  it('strips repeated leading www.', () => {
    expect(normalizeDomain('www.www.acme.com')).toBe('acme.com');
  });

  it('rejects non-http schemes', () => {
    expect(normalizeDomain('javascript://acme.com')).toBeNull();
    expect(normalizeDomain('javascript:alert(1)')).toBeNull();
    expect(normalizeDomain('ftp://acme.com')).toBeNull();
  });

  it('rejects emails and credentials', () => {
    expect(normalizeDomain('bob@acme.com')).toBeNull();
    expect(normalizeDomain('https://bob:pw@acme.com')).toBeNull();
  });

  it('rejects unusable input', () => {
    expect(normalizeDomain('localhost')).toBeNull();
    expect(normalizeDomain('www.')).toBeNull();
    expect(normalizeDomain('')).toBeNull();
  });
});
