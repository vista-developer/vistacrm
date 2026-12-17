import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import type { TimelineScopes } from '../common/authorization/record-links';
import { activityActions, mayDelete, visibleWhere } from './activity-access';

const COMPANY = 'company-1';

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
