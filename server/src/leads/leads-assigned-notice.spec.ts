import type { AuthUser } from '../common/types/auth-user';
import { LeadsService } from './leads.service';

const actor = {
  id: 'actor',
  companyId: 'c1',
  name: 'Asha',
  companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
  isSuperAdmin: false,
  permissions: { LEADS: { view: true, scope: 'COMPANY' } },
  teamScopeUserIds: ['actor'],
} as unknown as AuthUser;

type Recipient = {
  isActive: boolean;
  access: {
    id: string;
    companyRole: { systemRole: null };
    permissions: { LEADS: { view: boolean; scope: string } };
    teamScopeUserIds: string[];
  };
} | null;

function recipient(
  overrides: { view?: boolean; scope?: string; team?: string[] } = {},
): Recipient {
  return {
    isActive: true,
    access: {
      id: 'new-owner',
      companyRole: { systemRole: null },
      permissions: {
        LEADS: {
          view: overrides.view ?? true,
          scope: overrides.scope ?? 'OWN',
        },
      },
      teamScopeUserIds: overrides.team ?? ['new-owner'],
    },
  };
}

function build(found: Recipient) {
  const create = jest.fn(() => Promise.resolve(true));
  const leadNames = Array.from({ length: 7 }, (_, i) => ({
    id: `l${i + 1}`,
    name: `Lead ${i + 1}`,
    companyName: null,
  }));
  const tx = {
    lead: {
      updateManyAndReturn: jest.fn(
        (args: { where: { OR: { id: string }[] } }) =>
          Promise.resolve(args.where.OR.map(({ id }) => ({ id }))),
      ),
      findMany: jest.fn((args: { where: { id: { in: string[] } } }) =>
        Promise.resolve(
          leadNames.filter((lead) => args.where.id.in.includes(lead.id)),
        ),
      ),
    },
  };
  const service = new LeadsService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { recipientFor: jest.fn(() => Promise.resolve(found)) } as never,
    { record: jest.fn(() => Promise.resolve()) } as never,
    {} as never,
    {} as never,
    { create } as never,
  );
  return { service, tx, create };
}

const records = (n: number, ownerId = 'old-owner') =>
  Array.from({ length: n }, (_, i) => ({ id: `l${i + 1}`, ownerId }));

describe('LeadsService.reassign notices', () => {
  it('writes one notice for a reassign of seven leads', async () => {
    const { service, tx, create } = build(recipient());
    await service.reassign(
      tx as never,
      actor,
      records(7),
      'new-owner',
      'DIRECT',
    );
    expect(create).toHaveBeenCalledTimes(1);
    const [input, db] = create.mock.calls[0] as unknown as [
      { kind: string; title: string; userId: string; dedupeKey: string },
      unknown,
    ];
    expect(input).toMatchObject({
      kind: 'LEAD_ASSIGNED',
      userId: 'new-owner',
      title: 'Asha gave you 7 leads',
    });
    expect(input.dedupeKey).toMatch(/^lead-assigned:/);
    expect(db).toBe(tx);
  });

  it('writes none for self-assignment', async () => {
    const { service, tx, create } = build(recipient());
    await service.reassign(tx as never, actor, records(2), 'actor', 'DIRECT');
    expect(create).not.toHaveBeenCalled();
  });

  it('writes none when the new owner cannot view leads', async () => {
    const { service, tx, create } = build(recipient({ view: false }));
    await service.reassign(
      tx as never,
      actor,
      records(2),
      'new-owner',
      'DIRECT',
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('writes none when the new owner is inactive or not in the company', async () => {
    const inactive = recipient();
    if (inactive !== null) inactive.isActive = false;
    for (const found of [inactive, null]) {
      const { service, tx, create } = build(found);
      await service.reassign(
        tx as never,
        actor,
        records(2),
        'new-owner',
        'DIRECT',
      );
      expect(create).not.toHaveBeenCalled();
    }
  });

  it('writes none when nothing moved', async () => {
    const { service, tx, create } = build(recipient());
    await service.reassign(
      tx as never,
      actor,
      records(2, 'new-owner'),
      'new-owner',
      'DIRECT',
    );
    expect(create).not.toHaveBeenCalled();
  });
});

describe('LeadsService.createWithin notices', () => {
  function createBuild(found: Recipient) {
    const t = build(found);
    const service = t.service as unknown as {
      insertWithin: jest.Mock;
      loadDetail: jest.Mock;
      providedFields: jest.Mock;
      createWithin: (
        tx: unknown,
        user: AuthUser,
        dto: unknown,
        ownerId: string,
        contact: unknown,
      ) => Promise<unknown>;
    };
    service.insertWithin = jest.fn(() => Promise.resolve('l1'));
    service.loadDetail = jest.fn(() => Promise.resolve({ id: 'l1' }));
    service.providedFields = jest.fn(() => []);
    return {
      ...t,
      run: (ownerId: string) =>
        service.createWithin(t.tx, actor, {}, ownerId, {}),
    };
  }

  it('writes one notice when the owner is someone else', async () => {
    const { run, create } = createBuild(recipient());
    await run('new-owner');
    expect(create).toHaveBeenCalledTimes(1);
    expect(
      (
        create.mock.calls[0] as unknown as [
          { dedupeKey: string; title: string },
        ]
      )[0],
    ).toMatchObject({
      dedupeKey: 'lead-assigned:create:l1',
      title: 'Asha gave you a lead',
    });
  });

  it('writes none when the creator is the owner', async () => {
    const { run, create } = createBuild(recipient());
    await run('actor');
    expect(create).not.toHaveBeenCalled();
  });
});
