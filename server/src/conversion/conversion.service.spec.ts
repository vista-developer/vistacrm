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
const request = {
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
    get: jest.fn().mockResolvedValue({ status: 'CONVERTED' }),
  };
  const accounts = {
    createWithin: jest.fn().mockResolvedValue({ id: 'account' }),
    lockForLink: jest.fn().mockResolvedValue({ id: 'account' }),
    conversionRef: jest.fn().mockResolvedValue(null),
  };
  const contacts = {
    createWithin: jest.fn().mockResolvedValue({ id: 'contact' }),
    useForConversion: jest.fn(),
    conversionRef: jest.fn().mockResolvedValue(null),
  };
  const activities = { linkLeadConversion: jest.fn() };
  const files = { linkLeadConversion: jest.fn() };
  const users = { lockAssignee: jest.fn() };
  const deals = {
    createWithin: jest.fn().mockResolvedValue({ id: 'deal' }),
    conversionRef: jest.fn().mockResolvedValue(null),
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
  ] as unknown as ConstructorParameters<typeof ConversionService>;
  return {
    tx,
    leads,
    accounts,
    contacts,
    activities,
    files,
    users,
    deals,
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
      ['ACCOUNTS', 'CONTACTS'],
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
      'account',
      'contact',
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
    });
    expect(f.accounts.lockForLink).toHaveBeenCalledWith(f.tx, user, 'account');
    expect(f.contacts.useForConversion).toHaveBeenCalledWith(
      f.tx,
      user,
      'contact',
      'account',
    );
    expect(f.users.lockAssignee).not.toHaveBeenCalled();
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

  it('does not touch deals when the request has no newDeal', async () => {
    const f = fixture();
    await f.service.convert(user, 'lead', request);
    expect(f.deals.createWithin).not.toHaveBeenCalled();
    expect(f.leads.completeConversion.mock.calls[0]).toHaveLength(5);
  });
});

describe('lead conversion with a deal', () => {
  const newDeal = {
    title: 'Bookkeeping',
    amount: '1000.50',
    currency: 'USD',
    billingInterval: 'MONTHLY' as const,
    expectedCloseDate: '2027-03-01',
  };

  it('creates the deal for the new company, contact and the lead assignee, then completes the lead with it', async () => {
    const f = fixture();
    await f.service.convert(user, 'lead', { ...request, newDeal });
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
      'account',
      'contact',
      'deal',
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
    await f.service.convert(user, 'lead', { ...request, newDeal });
    f.leads.lockForConversion.mockResolvedValueOnce(converted);
    await f.service.convert(user, 'lead', { ...request, newDeal });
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
      first.service.convert(staff({ create: false }), 'lead', {
        ...request,
        newDeal,
      }),
    ).rejects.toThrow('You do not have permission to do this.');
    const second = fixture();
    await expect(
      second.service.convert(staff({}), 'lead', { ...request, newDeal }),
    ).rejects.toThrow("You can't create a deal for another person");
    for (const f of [first, second]) {
      expect(f.deals.createWithin).not.toHaveBeenCalled();
      expect(f.leads.completeConversion).not.toHaveBeenCalled();
    }
  });
});
