import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  activityActions,
  homeOf,
  mayDelete,
  ownWhere,
  timelineWhere,
  visibleWhere,
  type TimelineScopes,
} from './activity-access';

const COMPANY = 'company-1';
const ID = 'record-1';

function entry(flags: Partial<PermissionEntry> = {}): PermissionEntry {
  return {
    view: false,
    create: false,
    edit: false,
    delete: false,
    import: false,
    export: false,
    assign: false,
    send: false,
    configure: false,
    scope: 'COMPANY',
    ...flags,
  };
}

function userWith(
  grants: Partial<Record<PermissionModule, Partial<PermissionEntry>>>,
): AuthUser {
  const permissions = Object.fromEntries(
    Object.values(PermissionModule).map((module) => [
      module,
      entry(grants[module]),
    ]),
  ) as AuthUser['permissions'];
  return {
    id: 'me',
    companyId: COMPANY,
    permissions,
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
  } as unknown as AuthUser;
}

const SCOPES: TimelineScopes = {
  leads: { companyId: COMPANY, ownerId: 'lead-owner' },
  accounts: { companyId: COMPANY, ownerId: 'account-owner' },
  contacts: { companyId: COMPANY, ownerId: 'contact-owner' },
  deals: { companyId: COMPANY, ownerId: 'deal-owner' },
};

/** The OR branches of a timeline filter. */
function branches(
  where: ReturnType<typeof timelineWhere>,
): ReturnType<typeof timelineWhere>[] {
  return where.OR as ReturnType<typeof timelineWhere>[];
}

describe('timelineWhere (plan 14, 5.2)', () => {
  it('a lead gathers only its own activities', () => {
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

  it('drops the branch of a record type the reader cannot view', () => {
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
  });

  it('keeps every branch to its module scope, never the scope of another', () => {
    const text = JSON.stringify(timelineWhere('ACCOUNTS', ID, SCOPES));
    expect(text).toContain('lead-owner');
    expect(text).toContain('contact-owner');
    expect(text).toContain('deal-owner');
    // The company's own scope is not applied to other records' branches.
    expect(text).not.toContain('account-owner');
  });

  it('carries leadId null on every company and contact branch', () => {
    const own = (entity: 'ACCOUNTS' | 'CONTACTS'): unknown =>
      ownWhere(entity, ID);
    expect(own('ACCOUNTS')).toMatchObject({ leadId: null });
    expect(own('CONTACTS')).toMatchObject({ leadId: null });
    const company = branches(timelineWhere('ACCOUNTS', ID, SCOPES));
    // Own and contacts: a conversion's links on a lead's activity never match.
    expect(company[0]).toMatchObject({ leadId: null });
    expect(company[1]).toMatchObject({ leadId: null });
    expect(branches(timelineWhere('CONTACTS', ID, SCOPES))[0]).toMatchObject({
      leadId: null,
    });
    // Deal activities have no lead by the database check, so no filter needed.
    expect(ownWhere('DEALS', ID)).toEqual({ dealId: ID });
  });
});

describe('visibleWhere', () => {
  it('has one branch per viewable record type, each with its own scope', () => {
    const where = visibleWhere(SCOPES).OR as unknown[];
    expect(where).toEqual([
      { lead: { is: SCOPES.leads } },
      { deal: { is: SCOPES.deals } },
      { leadId: null, contact: { is: SCOPES.contacts } },
      { leadId: null, account: { is: SCOPES.accounts } },
    ]);
  });

  it('matches nothing without any scope', () => {
    expect(
      visibleWhere({ leads: null, accounts: null, contacts: null, deals: null })
        .OR,
    ).toEqual([]);
  });

  it('never lets a link added by a conversion decide', () => {
    // A lead activity linked to a company: only the lead branch can match it.
    const where = visibleWhere({
      leads: null,
      accounts: SCOPES.accounts,
      contacts: SCOPES.contacts,
      deals: null,
    }).OR as unknown[];
    expect(where).toEqual([
      { leadId: null, contact: { is: SCOPES.contacts } },
      { leadId: null, account: { is: SCOPES.accounts } },
    ]);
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

describe('activityActions and mayDelete', () => {
  const editor = userWith({
    ACTIVITIES: { view: true, edit: true },
    DEALS: { view: true, edit: true },
  });
  const deleter = userWith({
    ACTIVITIES: { view: true, edit: true },
    DEALS: { view: true, edit: true, delete: true },
  });

  it('lets the author edit and delete', () => {
    expect(activityActions(editor, 'DEALS', 'me', false)).toEqual({
      edit: true,
      delete: true,
    });
  });

  it('gives a non-author nothing to edit and no delete without Delete', () => {
    expect(activityActions(editor, 'DEALS', 'other', false)).toEqual({
      edit: false,
      delete: false,
    });
    expect(mayDelete(editor, 'DEALS', 'other')).toBe(false);
  });

  it('lets a holder of Delete on the home remove, not edit, another entry', () => {
    expect(activityActions(deleter, 'DEALS', 'other', false)).toEqual({
      edit: false,
      delete: true,
    });
    expect(mayDelete(deleter, 'DEALS', 'other')).toBe(true);
  });

  it('allows nothing on an archived home or a converted lead', () => {
    expect(activityActions(deleter, 'DEALS', 'me', true)).toEqual({
      edit: false,
      delete: false,
    });
  });

  it('needs ACTIVITIES.edit and edit on the home module', () => {
    const noActivitiesEdit = userWith({
      ACTIVITIES: { view: true },
      DEALS: { view: true, edit: true, delete: true },
    });
    const noDealEdit = userWith({
      ACTIVITIES: { view: true, edit: true },
      DEALS: { view: true },
    });
    expect(activityActions(noActivitiesEdit, 'DEALS', 'me', false)).toEqual({
      edit: false,
      delete: false,
    });
    expect(activityActions(noDealEdit, 'DEALS', 'me', false)).toEqual({
      edit: false,
      delete: false,
    });
  });

  it('asks the module of the home, not another', () => {
    const leadsOnly = userWith({
      ACTIVITIES: { view: true, edit: true },
      LEADS: { view: true, edit: true },
    });
    expect(activityActions(leadsOnly, 'LEADS', 'me', false).edit).toBe(true);
    expect(activityActions(leadsOnly, 'ACCOUNTS', 'me', false).edit).toBe(
      false,
    );
  });
});
