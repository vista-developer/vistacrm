import {
  homeOf,
  moduleOf,
  ownWhere,
  timelineWhere,
  type TimelineScopes,
} from './record-links';

const COMPANY = 'company-1';
const ID = 'record-1';

const SCOPES: TimelineScopes = {
  leads: { companyId: COMPANY, ownerId: 'lead-owner' },
  accounts: { companyId: COMPANY, ownerId: 'account-owner' },
  contacts: { companyId: COMPANY, ownerId: 'contact-owner' },
  deals: { companyId: COMPANY, ownerId: 'deal-owner' },
};

/** The OR branches of a timeline filter. */
function branches(
  where: ReturnType<typeof timelineWhere>,
): ReturnType<typeof timelineWhere>['OR'] {
  return where.OR;
}

describe('timelineWhere (plan 14, 5.2 and plan 16, 5.3)', () => {
  it('a lead gathers only its own rows', () => {
    expect(branches(timelineWhere('LEADS', ID, SCOPES))).toEqual([
      { leadId: ID },
    ]);
  });

  it('a deal gathers its own and those of the lead converted into it', () => {
    expect(branches(timelineWhere('DEALS', ID, SCOPES))).toEqual([
      { dealId: ID },
      {
        lead: {
          is: { AND: [SCOPES.leads, { convertedDealId: ID }] },
        },
      },
    ]);
  });

  it('a contact gathers its own, its deals and its converted leads', () => {
    expect(branches(timelineWhere('CONTACTS', ID, SCOPES))).toEqual([
      { leadId: null, contactId: ID },
      {
        deal: { is: { AND: [SCOPES.deals, { primaryContactId: ID }] } },
      },
      {
        lead: {
          is: { AND: [SCOPES.leads, { convertedContactId: ID }] },
        },
      },
    ]);
  });

  it('a company gathers its own, contacts, deals and converted leads', () => {
    expect(branches(timelineWhere('ACCOUNTS', ID, SCOPES))).toEqual([
      { leadId: null, accountId: ID },
      {
        leadId: null,
        contact: { is: { AND: [SCOPES.contacts, { accountId: ID }] } },
      },
      { deal: { is: { AND: [SCOPES.deals, { accountId: ID }] } } },
      {
        lead: {
          is: { AND: [SCOPES.leads, { convertedAccountId: ID }] },
        },
      },
    ]);
  });

  it('has no part for a record type the reader cannot view', () => {
    const none: TimelineScopes = {
      leads: null,
      accounts: SCOPES.accounts,
      contacts: null,
      deals: null,
    };
    expect(branches(timelineWhere('ACCOUNTS', ID, none))).toEqual([
      { leadId: null, accountId: ID },
    ]);
    expect(branches(timelineWhere('CONTACTS', ID, none))).toHaveLength(1);
    expect(branches(timelineWhere('DEALS', ID, none))).toHaveLength(1);

    const onlyDeals: TimelineScopes = { ...none, deals: SCOPES.deals };
    expect(branches(timelineWhere('ACCOUNTS', ID, onlyDeals))).toHaveLength(2);
    // Without lead view the converted lead's rows never come in.
    expect(JSON.stringify(timelineWhere('ACCOUNTS', ID, none))).not.toContain(
      'convertedAccountId',
    );
  });

  it('keeps every part to its module scope, never the scope of another', () => {
    const text = JSON.stringify(timelineWhere('ACCOUNTS', ID, SCOPES));
    expect(text).toContain('lead-owner');
    expect(text).toContain('contact-owner');
    expect(text).toContain('deal-owner');
    // The company's own scope is not applied to other records' parts.
    expect(text).not.toContain('account-owner');
  });

  it('carries leadId null on every company and contact part', () => {
    expect(ownWhere('ACCOUNTS', ID)).toMatchObject({ leadId: null });
    expect(ownWhere('CONTACTS', ID)).toMatchObject({ leadId: null });
    const company = branches(timelineWhere('ACCOUNTS', ID, SCOPES));
    // Own and contacts: a conversion's links on a lead's row never match.
    expect(company[0]).toMatchObject({ leadId: null });
    expect(company[1]).toMatchObject({ leadId: null });
    expect(branches(timelineWhere('CONTACTS', ID, SCOPES))[0]).toMatchObject({
      leadId: null,
    });
    // Deal rows have no lead by the database check, so no filter needed.
    expect(ownWhere('DEALS', ID)).toEqual({ dealId: ID });
  });

  it('never matches a lead row through a company or contact link alone', () => {
    // Every part that names an accountId or contactId directly also says
    // leadId null; the lead's own rows are reached only through the lead part.
    for (const entity of ['ACCOUNTS', 'CONTACTS'] as const) {
      const [own] = branches(timelineWhere(entity, ID, SCOPES));
      expect(own).toMatchObject({ leadId: null });
    }
  });
});

describe('homeOf', () => {
  const none = { leadId: null, accountId: null, contactId: null, dealId: null };

  it('is the lead when it is set, whatever a conversion added', () => {
    expect(
      homeOf({ ...none, leadId: 'l', accountId: 'a', contactId: 'c' }),
    ).toEqual({ entity: 'LEADS', id: 'l' });
  });

  it('is the one other link otherwise', () => {
    expect(homeOf({ ...none, dealId: 'd' })).toEqual({
      entity: 'DEALS',
      id: 'd',
    });
    expect(homeOf({ ...none, contactId: 'c' })).toEqual({
      entity: 'CONTACTS',
      id: 'c',
    });
    expect(homeOf({ ...none, accountId: 'a' })).toEqual({
      entity: 'ACCOUNTS',
      id: 'a',
    });
  });

  it('is nothing for a row with no link', () => {
    expect(homeOf(none)).toBeNull();
  });
});

describe('moduleOf', () => {
  it('maps each record type to its permission module', () => {
    expect(moduleOf('LEADS')).toBe('LEADS');
    expect(moduleOf('ACCOUNTS')).toBe('ACCOUNTS');
    expect(moduleOf('CONTACTS')).toBe('CONTACTS');
    expect(moduleOf('DEALS')).toBe('DEALS');
  });
});
