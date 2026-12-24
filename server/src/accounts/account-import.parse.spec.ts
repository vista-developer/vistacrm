import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  countryCodeOf,
  industryCodeOf,
  parseAccountRow,
  sizeCodeOf,
  type AccountContext,
} from './account-import.parse';

const ME = '6f1d9c1e-0b8a-4b5e-8f6a-2f3c7d9e1a12';

const user = {
  id: ME,
  companyId: 'c1',
  isSuperAdmin: false,
  companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
  permissions: {
    [PermissionModule.ACCOUNTS]: {
      view: true,
      create: true,
      edit: true,
      delete: false,
      import: true,
      export: false,
      assign: false,
      send: false,
      configure: false,
      scope: 'COMPANY',
    },
  },
} as unknown as AuthUser;

const ctx: AccountContext = {
  user,
  options: { duplicates: 'SKIP' },
  people: new Map(),
  unknownTags: new Set(),
};

describe('code lookups', () => {
  it('reads industry and size by label or code', () => {
    expect(industryCodeOf('Real estate')).toBe('REAL_ESTATE');
    expect(industryCodeOf('real_estate')).toBe('REAL_ESTATE');
    expect(industryCodeOf('Non-profit')).toBe('NON_PROFIT');
    expect(industryCodeOf('Banking')).toBeUndefined();
    expect(sizeCodeOf(' 11-50 ')).toBe('11-50');
    expect(sizeCodeOf('big')).toBeUndefined();
  });

  it('reads a country by name or ISO-2 code', () => {
    expect(countryCodeOf('ae')).toBe('AE');
    expect(countryCodeOf('United Arab Emirates')).toBe('AE');
    expect(countryCodeOf('india')).toBe('IN');
    expect(countryCodeOf('ZZ')).toBeUndefined();
    expect(countryCodeOf('Atlantis')).toBeUndefined();
  });
});

describe('parseAccountRow', () => {
  it('keys nothing for a name alone or a TRN alone', () => {
    const named = parseAccountRow({ name: 'Acme Trading LLC' }, 1, ctx);
    expect(named.problems).toEqual([]);
    expect(named.keys).toEqual([]);
    const taxed = parseAccountRow(
      { name: 'Acme', trn: '100234567890123' },
      1,
      ctx,
    );
    expect(taxed.keys).toEqual([
      { key: 'nametrn:acme|100234567890123', label: 'name and TRN' },
    ]);
  });

  it('keys a website without www', () => {
    const parsed = parseAccountRow(
      { name: 'Acme', website: 'https://www.acme.ae/home' },
      1,
      ctx,
    );
    expect(parsed.keys).toEqual([{ key: 'domain:acme.ae', label: 'website' }]);
  });

  it('does not key a free-mail website', () => {
    const parsed = parseAccountRow(
      { name: 'Acme', website: 'gmail.com' },
      1,
      ctx,
    );
    expect(parsed.keys.some((k) => k.label === 'website')).toBe(false);
  });

  it('reports each bad field in plain words without the value', () => {
    const parsed = parseAccountRow(
      {
        name: '',
        website: 'not a site',
        phone: 'abc',
        industry: 'Banking',
        size: 'big',
        country: 'Atlantis',
        trn: '123',
      },
      1,
      ctx,
    );
    expect(parsed.problems.map((p) => p.field).sort()).toEqual(
      ['country', 'industry', 'name', 'phone', 'size', 'trn', 'website'].sort(),
    );
    const text = parsed.problems.map((p) => p.message).join(' | ');
    for (const value of ['not a site', 'abc', 'Banking', 'Atlantis']) {
      expect(text).not.toContain(value);
    }
  });
});
