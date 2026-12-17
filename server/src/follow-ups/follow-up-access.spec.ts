import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  canSeeFollowUp,
  followUpActions,
  listScope,
  loggedEntry,
  recordVisible,
  searchWhere,
  type ActionInput,
  type SearchScopes,
} from './follow-up-access';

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
  teamScopeUserIds: string[] = ['me'],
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
    teamScopeUserIds,
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
  } as unknown as AuthUser;
}

const STAFF = userWith({
  TASKS: { view: true, create: true, edit: true, assign: true, delete: true },
  LEADS: { view: true, edit: true },
  ACTIVITIES: { view: true, create: true },
});

function input(overrides: Partial<ActionInput> = {}): ActionInput {
  return {
    status: 'OPEN',
    type: 'CALL',
    assigneeId: 'me',
    automatic: false,
    record: { entity: 'LEADS', ownerId: 'me', readOnly: false, visible: true },
    ...overrides,
  };
}

describe('listScope', () => {
  it('filters on the person, in the reader company', () => {
    const own = userWith({ TASKS: { view: true, scope: 'OWN' } });
    expect(listScope(own)).toEqual({ companyId: COMPANY, assigneeId: 'me' });
    const team = userWith({ TASKS: { view: true, scope: 'TEAM' } }, [
      'me',
      'a',
      'b',
    ]);
    expect(listScope(team)).toEqual({
      companyId: COMPANY,
      assigneeId: { in: ['me', 'a', 'b'] },
    });
    expect(listScope(STAFF)).toEqual({ companyId: COMPANY });
  });
});

describe('who sees a follow-up', () => {
  const salesperson = userWith({
    TASKS: { view: true, scope: 'OWN' },
    LEADS: { view: true, scope: 'OWN' },
  });

  it('by the person: assigned to me', () => {
    expect(
      canSeeFollowUp(salesperson, { assigneeId: 'me', recordVisible: false }),
    ).toBe(true);
  });

  it('by the record: a colleague follow-up on a record I may open', () => {
    expect(
      canSeeFollowUp(salesperson, { assigneeId: 'other', recordVisible: true }),
    ).toBe(true);
  });

  it('neither: not found', () => {
    expect(
      canSeeFollowUp(salesperson, {
        assigneeId: 'other',
        recordVisible: false,
      }),
    ).toBe(false);
  });

  it('never without TASKS view', () => {
    const nobody = userWith({ LEADS: { view: true } });
    expect(
      canSeeFollowUp(nobody, { assigneeId: 'me', recordVisible: true }),
    ).toBe(false);
  });

  it('a record is visible with view on its module and its owner in scope', () => {
    expect(recordVisible(salesperson, 'LEADS', 'me')).toBe(true);
    expect(recordVisible(salesperson, 'LEADS', 'other')).toBe(false);
    expect(recordVisible(salesperson, 'DEALS', 'me')).toBe(false);
  });
});

describe('followUpActions', () => {
  it('lets the person finish, move, give away and delete an open follow-up', () => {
    expect(followUpActions(STAFF, input())).toEqual({
      edit: true,
      assign: true,
      reopen: false,
      delete: true,
      log: true,
      outcome: true,
      planNext: true,
    });
  });

  it('offers an outcome only on a lead and not for type Other', () => {
    expect(
      followUpActions(
        STAFF,
        input({
          record: {
            entity: 'DEALS',
            ownerId: 'me',
            readOnly: false,
            visible: true,
          },
        }),
      ).outcome,
    ).toBe(false);
    expect(followUpActions(STAFF, input({ type: 'OTHER' })).outcome).toBe(
      false,
    );
    expect(followUpActions(STAFF, input({ type: 'WHATSAPP' })).outcome).toBe(
      true,
    );
  });

  it('finishing needs no edit on the record, but logging and the outcome do', () => {
    const noLeadEdit = userWith({
      TASKS: { view: true, edit: true, create: true },
      LEADS: { view: true },
      ACTIVITIES: { create: true },
    });
    expect(followUpActions(noLeadEdit, input())).toMatchObject({
      edit: true,
      log: false,
      outcome: false,
      planNext: false,
    });
  });

  it('logging needs ACTIVITIES.create; planning the next needs TASKS.create', () => {
    const noActivities = userWith({
      TASKS: { view: true, edit: true },
      LEADS: { view: true, edit: true },
    });
    expect(followUpActions(noActivities, input())).toMatchObject({
      edit: true,
      log: false,
      outcome: true,
      planNext: false,
    });
  });

  it('a hidden record allows finishing but never an outcome, log or next', () => {
    expect(
      followUpActions(
        STAFF,
        input({
          record: {
            entity: 'LEADS',
            ownerId: 'x',
            readOnly: false,
            visible: false,
          },
        }),
      ),
    ).toEqual({
      edit: true,
      assign: true,
      reopen: false,
      delete: true,
      log: false,
      outcome: false,
      planNext: false,
    });
  });

  it('a colleague follow-up is read-only for someone with Own scope', () => {
    const own = userWith({
      TASKS: { view: true, edit: true, create: true, scope: 'OWN' },
      LEADS: { view: true, edit: true },
    });
    const actions = followUpActions(own, input({ assigneeId: 'colleague' }));
    expect(Object.values(actions).every((flag) => !flag)).toBe(true);
  });

  it('a manager may act on someone in their team scope', () => {
    const manager = userWith(
      {
        TASKS: { view: true, edit: true, scope: 'TEAM' },
        LEADS: { view: true, edit: true },
      },
      ['me', 'report'],
    );
    expect(followUpActions(manager, input({ assigneeId: 'report' })).edit).toBe(
      true,
    );
    expect(
      followUpActions(manager, input({ assigneeId: 'stranger' })).edit,
    ).toBe(false);
  });

  it('a waiting step can be changed in no way', () => {
    const actions = followUpActions(
      STAFF,
      input({ status: 'WAITING', automatic: true }),
    );
    expect(Object.values(actions).every((flag) => !flag)).toBe(true);
  });

  it('an automatic open step can be finished but not given away or deleted', () => {
    expect(followUpActions(STAFF, input({ automatic: true }))).toMatchObject({
      edit: true,
      assign: false,
      delete: false,
    });
  });

  it('a closed follow-up can be reopened or deleted, an automatic one cannot', () => {
    expect(followUpActions(STAFF, input({ status: 'DONE' }))).toMatchObject({
      edit: false,
      reopen: true,
      delete: true,
    });
    expect(
      followUpActions(STAFF, input({ status: 'CANCELLED', automatic: true })),
    ).toMatchObject({ reopen: false, delete: false });
  });

  it('nothing changes on an archived record', () => {
    const actions = followUpActions(
      STAFF,
      input({
        status: 'DONE',
        record: {
          entity: 'LEADS',
          ownerId: 'me',
          readOnly: true,
          visible: true,
        },
      }),
    );
    expect(Object.values(actions).every((flag) => !flag)).toBe(true);
    expect(
      followUpActions(
        STAFF,
        input({
          record: {
            entity: 'LEADS',
            ownerId: 'me',
            readOnly: true,
            visible: true,
          },
        }),
      ).edit,
    ).toBe(false);
  });

  it('delete needs TASKS.delete', () => {
    const noDelete = userWith({ TASKS: { view: true, edit: true } });
    expect(followUpActions(noDelete, input()).delete).toBe(false);
  });
});

describe('searchWhere', () => {
  const scopes: SearchScopes = {
    leads: { companyId: COMPANY },
    accounts: { companyId: COMPANY },
    contacts: { companyId: COMPANY },
    deals: { companyId: COMPANY },
  };

  /** The relations a word is looked for in, besides the title. */
  function relationsOf(
    where: ReturnType<typeof searchWhere>[number],
  ): string[] {
    const or = (where.OR ?? []) as Record<string, unknown>[];
    return or
      .flatMap((branch) => Object.keys(branch))
      .filter((key) => key !== 'title');
  }

  it('looks in the title and every module the reader may view', () => {
    const [word] = searchWhere(scopes, 'acme');
    expect(word).toBeDefined();
    expect(relationsOf(word ?? {})).toEqual([
      'lead',
      'account',
      'contact',
      'deal',
    ]);
  });

  it('has no branch at all for a module without view', () => {
    const [word] = searchWhere(
      { ...scopes, leads: null, contacts: null },
      'acme',
    );
    expect(relationsOf(word ?? {})).toEqual(['account', 'deal']);
    const [titleOnly] = searchWhere(
      { leads: null, accounts: null, contacts: null, deals: null },
      'acme',
    );
    expect(relationsOf(titleOnly ?? {})).toEqual([]);
  });

  it('carries the module scope inside each record branch', () => {
    const [word] = searchWhere(
      { ...scopes, leads: { companyId: COMPANY, ownerId: 'me' } },
      'acme',
    );
    const lead = (word?.OR as Record<string, unknown>[]).find(
      (b) => 'lead' in b,
    );
    expect(JSON.stringify(lead)).toContain('"ownerId":"me"');
  });

  it('needs every word, at most five', () => {
    expect(searchWhere(scopes, 'one two')).toHaveLength(2);
    expect(searchWhere(scopes, 'a b c d e f g')).toHaveLength(5);
    expect(searchWhere(scopes, '   ')).toHaveLength(0);
  });
});

describe('loggedEntry', () => {
  it('writes the text as typed with the same type', () => {
    expect(
      loggedEntry({
        type: 'CALL',
        title: 'Day 2',
        text: 'Spoke to her',
        outcome: 'REACHED',
      }),
    ).toEqual({ type: 'CALL', subject: null, body: 'Spoke to her' });
    expect(
      loggedEntry({
        type: 'WHATSAPP',
        title: null,
        text: 'Sent the quote',
        outcome: null,
      }),
    ).toEqual({ type: 'WHATSAPP', subject: null, body: 'Sent the quote' });
  });

  it('takes the title as the subject of a meeting or an email', () => {
    expect(
      loggedEntry({
        type: 'MEETING',
        title: 'Kick-off',
        text: 'Went well',
        outcome: null,
      }),
    ).toEqual({ type: 'MEETING', subject: 'Kick-off', body: 'Went well' });
    expect(
      loggedEntry({
        type: 'EMAIL',
        title: 'Proposal',
        text: 'Sent',
        outcome: null,
      }),
    ).toEqual({ type: 'EMAIL', subject: 'Proposal', body: 'Sent' });
  });

  it('writes the title and the outcome when nothing was typed', () => {
    expect(
      loggedEntry({
        type: 'CALL',
        title: 'Follow-up day 2',
        text: null,
        outcome: 'NO_ANSWER',
      }),
    ).toEqual({
      type: 'CALL',
      subject: null,
      body: 'Follow-up day 2. No answer.',
    });
    expect(
      loggedEntry({
        type: 'CALL',
        title: null,
        text: null,
        outcome: 'REACHED',
      }),
    ).toEqual({ type: 'CALL', subject: null, body: 'Reached them.' });
    expect(
      loggedEntry({ type: 'CALL', title: null, text: null, outcome: null }),
    ).toEqual({ type: 'CALL', subject: null, body: 'Done.' });
    expect(
      loggedEntry({
        type: 'CALL',
        title: 'Call back?',
        text: null,
        outcome: null,
      }),
    ).toEqual({ type: 'CALL', subject: null, body: 'Call back? Done.' });
  });

  it('turns Other into a note, and only with text', () => {
    expect(
      loggedEntry({
        type: 'OTHER',
        title: 'Send form',
        text: 'Posted it',
        outcome: null,
      }),
    ).toEqual({ type: 'NOTE', subject: null, body: 'Posted it' });
    expect(
      loggedEntry({
        type: 'OTHER',
        title: 'Send form',
        text: null,
        outcome: null,
      }),
    ).toBeNull();
  });
});
