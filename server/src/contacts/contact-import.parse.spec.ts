import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { parseContactRow, type ContactContext } from './contact-import.parse';

const ME = '6f1d9c1e-0b8a-4b5e-8f6a-2f3c7d9e1a12';
const ACME = '8f1d9c1e-0b8a-4b5e-8f6a-2f3c7d9e1a14';
const OTHER = '9f1d9c1e-0b8a-4b5e-8f6a-2f3c7d9e1a15';

const user = {
  id: ME,
  companyId: 'c1',
  isSuperAdmin: false,
  companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
  permissions: {
    [PermissionModule.CONTACTS]: {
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

const ctx: ContactContext = {
  user,
  options: { duplicates: 'SKIP' },
  people: new Map(),
  unknownTags: new Set(),
  byName: new Map([
    ['acme trading', [ACME]],
    ['twin', [ACME, OTHER]],
  ]),
  byDomain: new Map([['acme.ae', [ACME]]]),
};

describe('parseContactRow', () => {
  it('needs a first name only, and keys the email', () => {
    const parsed = parseContactRow(
      { firstName: 'Sam', email: 'Sam@Acme.ae' },
      1,
      ctx,
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.keys).toEqual([{ key: 'email:sam@acme.ae', label: 'email' }]);
    expect(parsed.ownerId).toBeNull();
    const missing = parseContactRow({ firstName: '' }, 1, ctx);
    expect(missing.problems).toEqual([
      { field: 'firstName', message: 'First name is required' },
    ]);
  });

  it('finds the company by exact name ignoring case, or by its website', () => {
    const byName = parseContactRow(
      { firstName: 'Sam', company: 'ACME Trading' },
      1,
      ctx,
    );
    expect(byName.problems).toEqual([]);
    expect(JSON.stringify(byName.payload)).toContain(ACME);
    const byDomain = parseContactRow(
      { firstName: 'Sam', company: 'https://www.acme.ae' },
      1,
      ctx,
    );
    expect(byDomain.problems).toEqual([]);
    expect(JSON.stringify(byDomain.payload)).toContain(ACME);
  });

  it('fails the row when the company is not found or is ambiguous', () => {
    expect(
      parseContactRow({ firstName: 'Sam', company: 'Nowhere Ltd' }, 1, ctx)
        .problems,
    ).toEqual([
      {
        field: 'company',
        message:
          'Company not found. Import companies first or leave Company empty',
      },
    ]);
    expect(
      parseContactRow({ firstName: 'Sam', company: 'Twin' }, 1, ctx).problems,
    ).toEqual([
      { field: 'company', message: 'More than one company has this name' },
    ]);
  });

  it('adds a contact without a company when Company is empty', () => {
    const parsed = parseContactRow({ firstName: 'Sam' }, 1, ctx);
    expect(parsed.problems).toEqual([]);
    expect(JSON.stringify(parsed.payload)).not.toContain('accountId');
  });

  it('refuses a bad email and phone without repeating them', () => {
    const parsed = parseContactRow(
      { firstName: 'Sam', email: 'bad-email', phone: 'xyz' },
      1,
      ctx,
    );
    expect(parsed.problems.map((p) => p.field).sort()).toEqual([
      'email',
      'phone',
    ]);
    expect(parsed.problems.map((p) => p.message).join()).not.toMatch(
      /bad-email|xyz/,
    );
  });
});
