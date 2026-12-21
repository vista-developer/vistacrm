import {
  PROFORMA_LINK_LABEL,
  QUOTATION_LINK_LABEL,
  makeLinkToken as make,
  readLinkToken as read,
} from './link-token';

const SECRET = 'a'.repeat(40);
const ID = '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f60';
const makeLinkToken = (id: string, secret: string): string =>
  make(id, secret, QUOTATION_LINK_LABEL);
const readLinkToken = (token: unknown, secret: string): string | null =>
  read(token, secret, QUOTATION_LINK_LABEL);
const OTHER_ID = '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f61';

describe('link token', () => {
  it('round-trips a link id', () => {
    const token = makeLinkToken(ID, SECRET);
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);
    expect(readLinkToken(token, SECRET)).toBe(ID);
  });

  it('gives the same token for the same id and a different one for another id', () => {
    expect(makeLinkToken(ID, SECRET)).toBe(makeLinkToken(ID, SECRET));
    expect(makeLinkToken(ID, SECRET)).not.toBe(makeLinkToken(OTHER_ID, SECRET));
  });

  it('refuses a changed id part', () => {
    const [, signature] = makeLinkToken(ID, SECRET).split('.');
    const [forgedId] = makeLinkToken(OTHER_ID, SECRET).split('.');
    expect(readLinkToken(`${forgedId}.${signature}`, SECRET)).toBeNull();
  });

  it('refuses a changed signature', () => {
    const token = makeLinkToken(ID, SECRET);
    const last = token.slice(-1) === 'A' ? 'B' : 'A';
    expect(readLinkToken(`${token.slice(0, -1)}${last}`, SECRET)).toBeNull();
  });

  it('refuses a token made with another secret', () => {
    expect(readLinkToken(makeLinkToken(ID, SECRET), 'b'.repeat(40))).toBeNull();
  });

  it('refuses empty, long, mis-shaped and non-string values', () => {
    const token = makeLinkToken(ID, SECRET);
    for (const bad of [
      '',
      'x',
      '.',
      `${token}${token}`,
      `${token}.`,
      token.replace('.', ':'),
      ` ${token}`,
      'a'.repeat(5000),
      undefined,
      null,
      42,
      {},
    ]) {
      expect(readLinkToken(bad, SECRET)).toBeNull();
    }
  });

  it('only makes a token for a canonical lowercase id', () => {
    expect(() => makeLinkToken('not-an-id', SECRET)).toThrow(TypeError);
    expect(() => makeLinkToken(ID.toUpperCase(), SECRET)).toThrow(TypeError);
  });

  it('a quotation token fails on the proforma label and the other way round', () => {
    const quotation = make(ID, SECRET, QUOTATION_LINK_LABEL);
    const proforma = make(ID, SECRET, PROFORMA_LINK_LABEL);
    expect(quotation).not.toBe(proforma);
    expect(read(quotation, SECRET, PROFORMA_LINK_LABEL)).toBeNull();
    expect(read(proforma, SECRET, QUOTATION_LINK_LABEL)).toBeNull();
    expect(read(proforma, SECRET, PROFORMA_LINK_LABEL)).toBe(ID);
  });
});
