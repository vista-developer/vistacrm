import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import type { ImportAssignee } from '../users/users.types';
import {
  LEAD_IMPORT_COLUMNS,
  parseLeadRow,
  type LeadContext,
} from './lead-import.parse';

const SOURCE = '4f1d9c1e-0b8a-4b5e-8f6a-2f3c7d9e1a10';
const WEB = '5f1d9c1e-0b8a-4b5e-8f6a-2f3c7d9e1a11';
const ME = '6f1d9c1e-0b8a-4b5e-8f6a-2f3c7d9e1a12';
const LEE = '7f1d9c1e-0b8a-4b5e-8f6a-2f3c7d9e1a13';

function user(flags: { assign?: boolean; configure?: boolean }): AuthUser {
  const none = {
    view: true,
    create: true,
    edit: true,
    delete: false,
    import: true,
    export: false,
    assign: flags.assign ?? false,
    send: false,
    configure: flags.configure ?? false,
    scope: 'COMPANY',
  };
  return {
    id: ME,
    companyId: 'c1',
    isSuperAdmin: false,
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
    permissions: { [PermissionModule.LEADS]: none },
  } as unknown as AuthUser;
}

function context(
  overrides: Partial<LeadContext> & { people?: Map<string, ImportAssignee> },
): LeadContext {
  return {
    user: user({}),
    options: { duplicates: 'SKIP', defaultSourceId: SOURCE },
    sources: new Map([['website', WEB]]),
    people: new Map(),
    unknownTags: new Set(),
    ...overrides,
  };
}

const good = { name: 'Sam Lee', email: 'sam@acme.ae' };

describe('lead columns', () => {
  it('needs only Name', () => {
    expect(
      LEAD_IMPORT_COLUMNS.filter((c) => c.required).map((c) => c.label),
    ).toEqual(['Name']);
  });
});

describe('parseLeadRow', () => {
  it('accepts a name with an email, using the default source and the importer', () => {
    const parsed = parseLeadRow(good, 1, context({}));
    expect(parsed.problems).toEqual([]);
    expect(parsed.ownerId).toBe(ME);
    expect(parsed.keys).toEqual([{ key: 'email:sam@acme.ae', label: 'email' }]);
    expect(JSON.stringify(parsed.payload)).toContain(SOURCE);
  });

  it('keys a valid phone by its E.164 form', () => {
    const parsed = parseLeadRow(
      { name: 'Sam', phone: '050 123 4567' },
      2,
      context({}),
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.keys).toEqual([
      { key: 'phone:+971501234567', label: 'phone' },
    ]);
  });

  it('needs a name and a phone or an email', () => {
    const parsed = parseLeadRow({ name: '' }, 1, context({}));
    expect(parsed.problems).toEqual(
      expect.arrayContaining([
        { field: 'name', message: 'Name is required' },
        { field: 'phone', message: 'Enter a phone number or an email' },
      ]),
    );
    expect(parsed.payload).toBeNull();
  });

  it('refuses a bad email, a bad phone and a name that is too long', () => {
    const parsed = parseLeadRow(
      { name: 'x'.repeat(300), email: 'nope', phone: 'abc' },
      1,
      context({}),
    );
    const fields = parsed.problems.map((p) => p.field).sort();
    expect(fields).toEqual(['email', 'name', 'phone']);
    for (const problem of parsed.problems) {
      expect(problem.message).not.toContain('nope');
      expect(problem.message).not.toContain('abc');
    }
  });

  it('finds a source by name ignoring case, and refuses an unknown one', () => {
    const named = parseLeadRow({ ...good, source: 'WEBSITE' }, 1, context({}));
    expect(named.problems).toEqual([]);
    expect(JSON.stringify(named.payload)).toContain(WEB);
    const unknown = parseLeadRow(
      { ...good, source: 'Billboard' },
      1,
      context({}),
    );
    expect(unknown.problems).toEqual([
      {
        field: 'source',
        message: 'This source does not exist or is switched off',
      },
    ]);
  });

  it('assigns by email only with the Assign right and an assignable person', () => {
    const people = new Map<string, ImportAssignee>([
      ['lee@acme.ae', { id: LEE, assignable: true }],
      ['kim@acme.ae', { id: LEE, assignable: false }],
      ['sam', 'AMBIGUOUS'],
    ]);
    const allowed = context({ user: user({ assign: true }), people });
    expect(
      parseLeadRow({ ...good, owner: 'Lee@Acme.ae' }, 1, allowed).ownerId,
    ).toBe(LEE);
    expect(
      parseLeadRow({ ...good, owner: 'kim@acme.ae' }, 1, allowed).problems[0]
        ?.message,
    ).toBe('This person cannot be given these leads');
    expect(
      parseLeadRow({ ...good, owner: 'sam' }, 1, allowed).problems[0]?.message,
    ).toBe('More than one person has this name. Use their email');
    expect(
      parseLeadRow({ ...good, owner: 'nobody@acme.ae' }, 1, allowed).problems[0]
        ?.message,
    ).toBe('No active person has this email or name');
    expect(
      parseLeadRow({ ...good, owner: 'lee@acme.ae' }, 1, context({ people }))
        .problems[0]?.message,
    ).toBe('You cannot assign records to other people');
  });

  it('uses the Assign to option for rows without an owner', () => {
    const parsed = parseLeadRow(
      good,
      1,
      context({
        user: user({ assign: true }),
        options: { duplicates: 'SKIP', defaultSourceId: SOURCE, ownerId: LEE },
      }),
    );
    expect(parsed.ownerId).toBe(LEE);
    const refused = parseLeadRow(
      good,
      1,
      context({
        options: { duplicates: 'SKIP', defaultSourceId: SOURCE, ownerId: LEE },
      }),
    );
    expect(refused.problems[0]?.message).toBe(
      'You cannot assign records to other people',
    );
  });

  it('splits tags and refuses new tag names without the Configure right', () => {
    const ok = parseLeadRow({ ...good, tags: 'vip; new' }, 1, context({}));
    expect(ok.problems).toEqual([]);
    const refused = parseLeadRow(
      { ...good, tags: 'vip; brand new' },
      1,
      context({ unknownTags: new Set(['brand new']) }),
    );
    expect(refused.problems).toEqual([
      {
        field: 'tags',
        message:
          'A tag in this row does not exist yet. Ask someone who manages tags to add it',
      },
    ]);
  });
});
