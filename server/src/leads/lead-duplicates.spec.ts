import { allowedDuplicateCheck, mergeDuplicates } from './lead-duplicates';

const owner = { id: 'user', name: 'Rep', isActive: true };

describe('lead duplicate checks', () => {
  it('merges in module order, maps reasons and reports only the shared hidden total', () => {
    const result = mergeDuplicates({
      leads: {
        hiddenCount: 2,
        matches: [
          {
            entity: 'LEAD',
            id: 'lead',
            name: 'Lead',
            detail: null,
            leadStatus: 'NEW',
            archived: false,
            owner,
            reasons: ['PHONE'],
          },
        ],
      },
      contacts: {
        hiddenCount: 1,
        matches: [
          {
            id: 'contact',
            name: 'Contact',
            account: null,
            archived: false,
            owner,
            reasons: ['EMAIL', 'NAME'],
          },
        ],
      },
      accounts: {
        hiddenCount: 3,
        matches: [
          {
            id: 'account',
            name: 'Company',
            domain: 'example.test',
            status: 'PROSPECT',
            archived: true,
            owner,
            reasons: ['NAME', 'DOMAIN', 'TRN'],
          },
        ],
      },
    });
    expect(result.hiddenCount).toBe(6);
    expect(
      result.matches.map(({ entity, reasons }) => ({ entity, reasons })),
    ).toEqual([
      { entity: 'LEAD', reasons: ['PHONE'] },
      { entity: 'CONTACT', reasons: ['EMAIL'] },
      { entity: 'ACCOUNT', reasons: ['COMPANY_NAME', 'DOMAIN'] },
    ]);
  });

  it('never invokes a module lookup when it is not allowed', async () => {
    const check = jest.fn(() =>
      Promise.resolve({ matches: [], hiddenCount: 4 }),
    );
    const result = await allowedDuplicateCheck(false, check);
    expect(check).not.toHaveBeenCalled();
    expect(
      mergeDuplicates({ leads: null, contacts: result, accounts: null }),
    ).toEqual({ matches: [], hiddenCount: 0 });
  });
});
