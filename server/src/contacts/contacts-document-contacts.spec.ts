import { ContactsService } from './contacts.service';

jest.mock('../accounts/accounts.service', () => ({
  AccountsService: class AccountsService {},
}));
jest.mock('../tags/tags.service', () => ({
  TagsService: class TagsService {},
}));

type Where = Record<string, unknown>;
type Args = { where: Where; take: number };

function build(marked: string[], primary: string | null) {
  const findMany = jest.fn(() => Promise.resolve(marked.map((id) => ({ id }))));
  const findFirst = jest.fn(() =>
    Promise.resolve(primary === null ? null : { id: primary }),
  );
  const prisma = { contact: { findMany, findFirst } };
  const service = new ContactsService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, findMany, findFirst };
}

describe('ContactsService.documentContactIds', () => {
  it('returns the contacts marked "Sends documents", with an email, not archived, capped', async () => {
    const { service, findMany, findFirst } = build(['a', 'b'], 'p');
    expect(await service.documentContactIds('co', 'acc', 10)).toEqual([
      'a',
      'b',
    ]);
    const call = (findMany.mock.calls as unknown as [Args][])[0]?.[0];
    expect(call?.where).toEqual({
      companyId: 'co',
      accountId: 'acc',
      archivedAt: null,
      email: { not: null },
      isDocumentsContact: true,
    });
    expect(call?.take).toBe(10);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('falls back to the primary contact with an email when none is marked', async () => {
    const { service, findFirst } = build([], 'p');
    expect(await service.documentContactsOf('co', 'acc', 10)).toEqual({
      ids: ['p'],
      marked: false,
    });
    expect(
      (findFirst.mock.calls as unknown as [Args][])[0]?.[0].where,
    ).toMatchObject({
      companyId: 'co',
      accountId: 'acc',
      isPrimary: true,
      archivedAt: null,
      email: { not: null },
    });
  });

  it('is empty when nobody can be asked, and never looks at billing contacts', async () => {
    const { service, findMany, findFirst } = build([], null);
    expect(await service.documentContactIds('co', 'acc', 10)).toEqual([]);
    expect(
      JSON.stringify([findMany.mock.calls, findFirst.mock.calls]),
    ).not.toContain('isBillingContact');
  });
});
