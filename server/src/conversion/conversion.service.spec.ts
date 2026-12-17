import { ConflictException } from '@nestjs/common';
import { ConversionService } from './conversion.service';
import type { AuthUser } from '../common/types/auth-user';
import type { Prisma } from '../generated/prisma/client';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

const user = {
  id: 'operator',
  companyId: 'company',
  companyRole: { systemRole: 'SUPER_ADMIN' },
} as AuthUser;
const assignee = 'lead-assignee';
const qualified = { status: 'QUALIFIED', archivedAt: null, ownerId: assignee };
const converted = { ...qualified, status: 'CONVERTED' };
const newDeal = {
  title: 'Bookkeeping',
  amount: '1000.50',
  currency: 'USD',
  billingInterval: 'MONTHLY' as const,
  expectedCloseDate: '2027-03-01',
};

const request = {
  newDeal,
  newAccount: { name: 'Company' },
  newContact: { firstName: 'Asha', lastName: 'Shah' },
};

function fixture() {
  const tx = {} as Prisma.TransactionClient;
  const prisma = {
    $transaction: jest.fn(
      (operation: (client: Prisma.TransactionClient) => Promise<unknown>) =>
        operation(tx),
    ),
  };
  const leads = {
    conversionState: jest.fn().mockResolvedValue(qualified),
    lockForConversion: jest.fn().mockResolvedValue(qualified),
    completeConversion: jest.fn(),
    listConversions: jest.fn(),
    undoPreviewState: jest.fn(),
    lockForUndo: jest.fn(),
    completeUndo: jest.fn(),
    setNextFollowUp: jest.fn(),
    recordUndone: jest.fn(),
    get: jest.fn().mockResolvedValue({ status: 'CONVERTED' }),
  };
  const accounts = {
    createWithin: jest.fn().mockResolvedValue({ id: 'account' }),
    lockForLink: jest.fn().mockResolvedValue({ id: 'account' }),
    conversionRef: jest.fn().mockResolvedValue(null),
    undoFacts: jest.fn(),
    deleteForUndo: jest.fn(),
  };
  const contacts = {
    createWithin: jest.fn().mockResolvedValue({ id: 'contact' }),
    useForConversion: jest.fn(),
    conversionRef: jest.fn().mockResolvedValue(null),
    undoFacts: jest.fn(),
    deleteForUndo: jest.fn(),
  };
  const activities = {
    linkLeadConversion: jest.fn(),
    unlinkLeadConversion: jest.fn(),
  };
  const files = {
    linkLeadConversion: jest.fn(),
    unlinkLeadConversion: jest.fn(),
  };
  const users = { lockAssignee: jest.fn() };
  const deals = {
    createWithin: jest.fn().mockResolvedValue({ id: 'deal' }),
    conversionRef: jest.fn().mockResolvedValue(null),
    undoFacts: jest.fn(),
    deleteForUndo: jest.fn(),
  };
  const followUps = {
    moveToDeal: jest.fn(),
    returnToLead: jest.fn().mockResolvedValue(null),
  };
  const dependencies = [
    prisma,
    leads,
    accounts,
    contacts,
    activities,
    files,
    users,
    deals,
    followUps,
  ] as unknown as ConstructorParameters<typeof ConversionService>;
  return {
    tx,
    prisma,
    leads,
    accounts,
    contacts,
    activities,
    files,
    users,
    deals,
    followUps,
    service: new ConversionService(...dependencies),
  };
}

describe('lead conversion', () => {
  it('creates both records for the lead assignee and links inherited records in the same transaction', async () => {
    const f = fixture();
    await expect(
      f.service.convert(user, 'lead', request),
    ).resolves.toMatchObject({ status: 'CONVERTED' });
    expect(f.users.lockAssignee).toHaveBeenCalledWith(
      f.tx,
      user,
      assignee,
      ['ACCOUNTS', 'CONTACTS', 'DEALS'],
      'ownerId',
    );
    expect(f.accounts.createWithin).toHaveBeenCalledWith(
      f.tx,
      user,
      request.newAccount,
      assignee,
    );
    expect(f.contacts.createWithin).toHaveBeenCalledWith(
      f.tx,
      user,
      { ...request.newContact, accountId: 'account' },
      assignee,
    );
    for (const module of [f.activities, f.files]) {
      expect(module.linkLeadConversion).toHaveBeenCalledWith(
        f.tx,
        user,
        'lead',
        'account',
        'contact',
      );
    }
    expect(f.leads.completeConversion).toHaveBeenCalledWith(
      f.tx,
      user,
      'lead',
      {
        accountId: 'account',
        contactId: 'contact',
        dealId: 'deal',
        accountCreated: true,
        contactCreated: true,
      },
    );
  });

  it('flags a record as created only when this conversion created it', async () => {
    const f = fixture();
    await f.service.convert(user, 'lead', {
      accountId: 'account',
      newContact: request.newContact,
      newDeal,
    });
    expect(f.leads.completeConversion).toHaveBeenLastCalledWith(
      f.tx,
      user,
      'lead',
      expect.objectContaining({ accountCreated: false, contactCreated: true }),
    );
    await f.service.convert(user, 'lead', {
      newAccount: request.newAccount,
      contactId: 'contact',
      newDeal,
    });
    expect(f.leads.completeConversion).toHaveBeenLastCalledWith(
      f.tx,
      user,
      'lead',
      expect.objectContaining({ accountCreated: true, contactCreated: false }),
    );
  });

  it('does not create duplicates when conversion is retried or committed while waiting for the lock', async () => {
    const f = fixture();
    f.leads.lockForConversion.mockResolvedValueOnce(converted);
    await f.service.convert(user, 'lead', request);
    f.leads.conversionState.mockResolvedValueOnce(converted);
    await f.service.convert(user, 'lead', request);
    expect(f.accounts.createWithin).not.toHaveBeenCalled();
    expect(f.contacts.createWithin).not.toHaveBeenCalled();
    expect(f.leads.completeConversion).not.toHaveBeenCalled();
  });

  it('reuses existing destinations without assigning a new owner', async () => {
    const f = fixture();
    await f.service.convert(user, 'lead', {
      accountId: 'account',
      contactId: 'contact',
      newDeal,
    });
    expect(f.accounts.lockForLink).toHaveBeenCalledWith(f.tx, user, 'account');
    expect(f.contacts.useForConversion).toHaveBeenCalledWith(
      f.tx,
      user,
      'contact',
      'account',
    );
    expect(f.accounts.createWithin).not.toHaveBeenCalled();
    expect(f.contacts.createWithin).not.toHaveBeenCalled();
  });

  it('refuses an unqualified lead and a destination outside the reader scope', async () => {
    const f = fixture();
    f.leads.conversionState.mockResolvedValueOnce({
      ...qualified,
      status: 'CONTACTED',
    });
    await expect(f.service.convert(user, 'lead', request)).rejects.toThrow(
      'Only qualified leads can be converted',
    );
    await expect(
      f.service.list(user, {
        entity: 'ACCOUNTS',
        id: 'hidden',
        page: 1,
        limit: 20,
      }),
    ).rejects.toThrow('Company not found');
    expect(f.leads.listConversions).not.toHaveBeenCalled();
    expect(f.leads.completeConversion).not.toHaveBeenCalled();
  });
});

describe('lead conversion with a deal', () => {
  it('creates the deal for the new company, contact and the lead assignee, then completes the lead with it', async () => {
    const f = fixture();
    await f.service.convert(user, 'lead', request);
    expect(f.users.lockAssignee).toHaveBeenCalledWith(
      f.tx,
      user,
      assignee,
      ['ACCOUNTS', 'CONTACTS', 'DEALS'],
      'ownerId',
    );
    expect(f.deals.createWithin).toHaveBeenCalledWith(
      f.tx,
      user,
      { ...newDeal, accountId: 'account', primaryContactId: 'contact' },
      assignee,
    );
    expect(f.leads.completeConversion).toHaveBeenCalledWith(
      f.tx,
      user,
      'lead',
      {
        accountId: 'account',
        contactId: 'contact',
        dealId: 'deal',
        accountCreated: true,
        contactCreated: true,
      },
    );
  });

  it('checks the assignee for deals even when the company and contact already exist', async () => {
    const f = fixture();
    await f.service.convert(user, 'lead', {
      accountId: 'account',
      contactId: 'contact',
      newDeal,
    });
    expect(f.users.lockAssignee).toHaveBeenCalledWith(
      f.tx,
      user,
      assignee,
      ['DEALS'],
      'ownerId',
    );
    expect(f.deals.createWithin).toHaveBeenCalledTimes(1);
  });

  it('never creates a deal on a retry or when the lead converted while waiting', async () => {
    const f = fixture();
    f.leads.conversionState.mockResolvedValueOnce(converted);
    await f.service.convert(user, 'lead', request);
    f.leads.lockForConversion.mockResolvedValueOnce(converted);
    await f.service.convert(user, 'lead', request);
    expect(f.deals.createWithin).not.toHaveBeenCalled();
    expect(f.leads.completeConversion).not.toHaveBeenCalled();
  });

  it('refuses without DEALS create, and for another person without DEALS assign', async () => {
    const flags = {
      view: true,
      create: true,
      edit: true,
      delete: false,
      import: false,
      export: false,
      assign: false,
      send: false,
      configure: false,
    };
    const staff = (deals: Partial<typeof flags>): AuthUser =>
      ({
        id: 'staff',
        companyId: 'company',
        companyRole: { systemRole: null },
        permissions: {
          LEADS: flags,
          ACCOUNTS: { ...flags, assign: true },
          CONTACTS: { ...flags, assign: true },
          DEALS: { ...flags, ...deals },
        },
      }) as unknown as AuthUser;

    const first = fixture();
    await expect(
      first.service.convert(staff({ create: false }), 'lead', request),
    ).rejects.toThrow("you can't create deals");
    const second = fixture();
    await expect(
      second.service.convert(staff({}), 'lead', request),
    ).rejects.toThrow("You can't create a deal for another person");
    for (const f of [first, second]) {
      expect(f.deals.createWithin).not.toHaveBeenCalled();
      expect(f.leads.completeConversion).not.toHaveBeenCalled();
    }
  });
});

describe('undo conversion', () => {
  const convertedAt = '2026-12-17T10:00:00.000Z';
  const dto = {
    convertedAt,
    deleteAccount: true,
    deleteContact: true,
    deleteDeal: true,
  };
  const state = {
    convertedAt: new Date(convertedAt),
    accountId: 'account',
    contactId: 'contact',
    dealId: 'deal',
    createdAccount: true,
    createdContact: true,
  };
  const base = {
    visible: true,
    archived: false,
    changed: false,
    otherRecords: false,
  };

  function undoFixture() {
    const f = fixture();
    const calls: string[] = [];
    const note = (name: string) => () => {
      calls.push(name);
      return Promise.resolve();
    };
    Object.assign(f.leads, {
      undoPreviewState: jest.fn().mockResolvedValue(state),
      lockForUndo: jest.fn().mockImplementation(() => {
        calls.push('lead.lock');
        return Promise.resolve(state);
      }),
      completeUndo: jest.fn().mockImplementation(note('lead.complete')),
      recordUndone: jest.fn().mockImplementation(note('lead.audit')),
    });
    Object.assign(f.accounts, {
      undoFacts: jest.fn().mockResolvedValue({
        ...base,
        id: 'account',
        name: 'Acme',
        isProspect: true,
        otherContacts: false,
        otherDeals: false,
        otherLeads: false,
        childCompanies: false,
      }),
      deleteForUndo: jest.fn().mockImplementation(note('account.delete')),
    });
    Object.assign(f.contacts, {
      undoFacts: jest.fn().mockResolvedValue({
        ...base,
        id: 'contact',
        name: 'Asha',
        accountId: 'account',
        otherDeals: false,
        otherLeads: false,
      }),
      deleteForUndo: jest.fn().mockImplementation(note('contact.delete')),
    });
    Object.assign(f.deals, {
      undoFacts: jest.fn().mockResolvedValue({
        ...base,
        id: 'deal',
        name: 'Deal',
        accountId: 'account',
        contactId: 'contact',
        stage: 'OPEN',
        otherLeads: false,
      }),
      deleteForUndo: jest.fn().mockImplementation(note('deal.delete')),
    });
    Object.assign(f.activities, {
      unlinkLeadConversion: jest.fn().mockImplementation(note('notes.unlink')),
    });
    Object.assign(f.files, {
      unlinkLeadConversion: jest.fn().mockImplementation(note('files.unlink')),
    });
    return { ...f, calls };
  }

  function writes(f: ReturnType<typeof undoFixture>): number {
    return [
      f.leads.completeUndo,
      f.leads.recordUndone,
      f.activities.unlinkLeadConversion,
      f.files.unlinkLeadConversion,
      f.accounts.deleteForUndo,
      f.contacts.deleteForUndo,
      f.deals.deleteForUndo,
    ].reduce((n, fn: jest.Mock) => n + fn.mock.calls.length, 0);
  }

  it('updates the lead before any delete, then deletes deal, contact, company', async () => {
    const f = undoFixture();
    const result = await f.service.undo(user, 'lead', dto);
    expect(f.calls).toEqual([
      'lead.lock',
      'lead.complete',
      'notes.unlink',
      'files.unlink',
      'deal.delete',
      'contact.delete',
      'account.delete',
      'lead.audit',
    ]);
    expect(result).toMatchObject({
      deleted: ['DEAL', 'CONTACT', 'ACCOUNT'],
      kept: [],
    });
    expect(f.deals.deleteForUndo).toHaveBeenCalledWith(
      f.tx,
      user,
      'deal',
      'lead',
    );
    expect(f.leads.recordUndone).toHaveBeenCalledWith(
      f.tx,
      user,
      'lead',
      { accountId: 'account', contactId: 'contact', dealId: 'deal' },
      ['DEAL', 'CONTACT', 'ACCOUNT'],
    );
  });

  it('locks in the order lead, company, contact, deal', async () => {
    const f = undoFixture();
    await f.service.undo(user, 'lead', dto);
    const order = [
      f.leads.lockForUndo,
      f.accounts.undoFacts,
      f.contacts.undoFacts,
      f.deals.undoFacts,
    ].map((fn: jest.Mock) => fn.mock.invocationCallOrder[0]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(f.accounts.undoFacts).toHaveBeenCalledWith(
      f.tx,
      user,
      expect.objectContaining({ leadId: 'lead' }),
      true,
    );
  });

  it('deletes only what was asked for, and enforces needs on the server', async () => {
    const f = undoFixture();
    const result = await f.service.undo(user, 'lead', {
      ...dto,
      deleteDeal: false,
    });
    expect(result).toMatchObject({ deleted: [], kept: ['CONTACT', 'ACCOUNT'] });
    expect(f.deals.deleteForUndo).not.toHaveBeenCalled();
    expect(f.contacts.deleteForUndo).not.toHaveBeenCalled();
    expect(f.accounts.deleteForUndo).not.toHaveBeenCalled();
    expect(f.leads.completeUndo).toHaveBeenCalledTimes(1);
  });

  it('never deletes records the conversion did not create', async () => {
    const f = undoFixture();
    f.leads.lockForUndo.mockResolvedValue({
      ...state,
      createdAccount: false,
      createdContact: false,
    });
    const result = await f.service.undo(user, 'lead', dto);
    expect(result.deleted).toEqual(['DEAL']);
    expect(f.contacts.deleteForUndo).not.toHaveBeenCalled();
    expect(f.accounts.deleteForUndo).not.toHaveBeenCalled();
  });

  it.each([
    ['WON', "This lead's deal is won, so the conversion can't be undone."],
    [
      'LOST',
      "This lead's deal is lost, so the conversion can't be undone. Reopen the deal first.",
    ],
  ])(
    'refuses a %s deal, hidden or not, with nothing written',
    async (stage, message) => {
      for (const hidden of [false, true]) {
        const f = undoFixture();
        f.deals.undoFacts.mockResolvedValue({
          ...base,
          id: 'deal',
          name: hidden ? null : 'Deal',
          visible: !hidden,
          accountId: 'account',
          contactId: 'contact',
          stage,
          otherLeads: false,
        });
        await expect(f.service.undo(user, 'lead', dto)).rejects.toThrow(
          message,
        );
        expect(writes(f)).toBe(0);
      }
    },
  );

  it('refuses a second undo, another convertedAt and an archived lead with nothing written', async () => {
    for (const message of [
      'This conversion was already undone or changed. Refresh to see the lead.',
      'Unarchive this lead before undoing its conversion',
    ]) {
      const f = undoFixture();
      f.leads.lockForUndo.mockRejectedValue(new ConflictException(message));
      await expect(f.service.undo(user, 'lead', dto)).rejects.toThrow(message);
      expect(writes(f)).toBe(0);
      expect(f.accounts.undoFacts).not.toHaveBeenCalled();
    }
  });

  it('refuses without LEADS configure, in both routes, before touching anything', async () => {
    const f = undoFixture();
    const flags = {
      view: true,
      create: true,
      edit: true,
      delete: true,
      import: false,
      export: false,
      assign: true,
      send: false,
      configure: false,
    };
    const staff = {
      id: 'staff',
      companyId: 'company',
      companyRole: { systemRole: null },
      permissions: {
        LEADS: flags,
        ACCOUNTS: flags,
        CONTACTS: flags,
        DEALS: flags,
      },
    } as unknown as AuthUser;
    await expect(f.service.undo(staff, 'lead', dto)).rejects.toThrow(
      'You do not have permission to do this.',
    );
    await expect(f.service.undoPreview(staff, 'lead')).rejects.toThrow(
      'You do not have permission to do this.',
    );
    expect(f.leads.lockForUndo).not.toHaveBeenCalled();
    expect(f.leads.undoPreviewState).not.toHaveBeenCalled();
  });

  it('maps a foreign key refusal and a repeated deadlock to the 409 busy message', async () => {
    const f = undoFixture();
    f.deals.deleteForUndo.mockRejectedValue({ code: 'P2003' });
    await expect(f.service.undo(user, 'lead', dto)).rejects.toThrow(
      'These records are being changed right now. Try again.',
    );
    const g = undoFixture();
    g.deals.deleteForUndo.mockRejectedValue({ code: 'P2034' });
    await expect(g.service.undo(user, 'lead', dto)).rejects.toThrow(
      'These records are being changed right now. Try again.',
    );
    expect(g.prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('previews without locks or writes, and an empty list when blocked', async () => {
    const f = undoFixture();
    const preview = await f.service.undoPreview(user, 'lead');
    expect(preview.convertedAt).toBe(convertedAt);
    expect(preview.blocked).toBeNull();
    expect(preview.items.map((i) => i.kind)).toEqual([
      'DEAL',
      'CONTACT',
      'ACCOUNT',
    ]);
    expect(f.accounts.undoFacts).toHaveBeenCalledWith(
      f.prisma,
      user,
      expect.objectContaining({ leadId: 'lead' }),
      false,
    );
    expect(f.leads.lockForUndo).not.toHaveBeenCalled();
    expect(writes(f)).toBe(0);
    f.deals.undoFacts.mockResolvedValue({
      ...base,
      id: 'deal',
      name: 'Deal',
      accountId: 'account',
      contactId: 'contact',
      stage: 'LOST',
      otherLeads: false,
    });
    await expect(f.service.undoPreview(user, 'lead')).resolves.toMatchObject({
      blocked: 'LOST',
      items: [],
    });
  });
});
