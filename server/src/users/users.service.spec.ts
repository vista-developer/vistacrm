import { PermissionModule } from '../generated/prisma/client';
import { UsersService } from './users.service';

function build(rows: { id: string }[]): {
  service: UsersService;
  findMany: jest.Mock;
} {
  const findMany = jest.fn(() => Promise.resolve(rows));
  const service = new UsersService(
    { user: { findMany } } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, findMany };
}

type Where = {
  companyId: string;
  isActive: boolean;
  companyRole: {
    companyId: string;
    OR: [
      { systemRole: string },
      {
        permissions: {
          some: { module: string; canView: boolean; scope: string };
        };
      },
    ];
  };
};

const whereOf = (findMany: jest.Mock): Where =>
  (findMany.mock.calls[0] as unknown as [{ where: Where }])[0].where;

type Flags = {
  sendResetLink: boolean;
  setPassword: boolean;
};

function resetFlags(
  record: { id?: string; isActive?: boolean; passwordSetAt?: Date | null },
  options: { locked?: boolean; configure?: boolean } = {},
): Flags {
  const access = {
    lockReason: (_a: unknown, target: { roleId: string }): string | null =>
      target.roleId === 'locked' ? 'Only a Super Admin can manage this.' : null,
  };
  const service = new UsersService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    access as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const actor = {
    id: 'admin',
    companyRole: { systemRole: 'ADMIN' },
    permissions: {
      USERS: { edit: true, configure: options.configure ?? true },
    },
  };
  const row = {
    id: record.id ?? 'target',
    name: 'T',
    email: 't@x.test',
    avatar: null,
    isActive: record.isActive ?? true,
    passwordSetAt:
      record.passwordSetAt === undefined ? new Date() : record.passwordSetAt,
    createdAt: new Date(),
    companyRole: {
      id: options.locked ? 'locked' : 'role',
      name: 'R',
      systemRole: null,
    },
    team: null,
    reportingManager: null,
  };
  const summary = (
    service as unknown as {
      toSummary: (u: unknown, a: unknown, r: unknown) => { actions: Flags };
    }
  ).toSummary(actor, {}, row);
  return {
    sendResetLink: summary.actions.sendResetLink,
    setPassword: summary.actions.setPassword,
  };
}

describe('UsersService.toSummary reset flags (plan 28e, 7.1)', () => {
  it('offers both actions for an active person with a password', () => {
    expect(resetFlags({})).toEqual({ sendResetLink: true, setPassword: true });
  });

  it('offers neither on your own row', () => {
    expect(resetFlags({ id: 'admin' })).toEqual({
      sendResetLink: false,
      setPassword: false,
    });
  });

  it('offers neither for an inactive person', () => {
    expect(resetFlags({ isActive: false })).toEqual({
      sendResetLink: false,
      setPassword: false,
    });
  });

  it('offers only Set password to an invited person with no password yet', () => {
    expect(resetFlags({ passwordSetAt: null })).toEqual({
      sendResetLink: false,
      setPassword: true,
    });
  });

  it('offers neither for someone you cannot manage', () => {
    expect(resetFlags({}, { locked: true })).toEqual({
      sendResetLink: false,
      setPassword: false,
    });
  });

  it('offers neither without USERS Configure', () => {
    expect(resetFlags({}, { configure: false })).toEqual({
      sendResetLink: false,
      setPassword: false,
    });
  });
});

describe('UsersService.moduleAdminIds', () => {
  it('asks for active users of the company with Company-scope view of the module, Super Admin included', async () => {
    const { service, findMany } = build([{ id: 'a' }, { id: 'b' }]);
    const ids = await service.moduleAdminIds(
      'co',
      PermissionModule.CLIENT_SERVICES,
      50,
    );
    expect(ids).toEqual(['a', 'b']);
    const where = whereOf(findMany);
    expect(where.companyId).toBe('co');
    expect(where.isActive).toBe(true);
    expect(where.companyRole.companyId).toBe('co');
    expect(where.companyRole.OR[0]).toEqual({ systemRole: 'SUPER_ADMIN' });
    expect(where.companyRole.OR[1].permissions.some).toEqual({
      module: 'CLIENT_SERVICES',
      canView: true,
      scope: 'COMPANY',
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 50, orderBy: { id: 'asc' } }),
    );
  });

  it('billingAdminIds is the same lookup for BILLING', async () => {
    const { service, findMany } = build([{ id: 'x' }]);
    await expect(service.billingAdminIds('co', 10)).resolves.toEqual(['x']);
    expect(whereOf(findMany).companyRole.OR[1].permissions.some.module).toBe(
      'BILLING',
    );
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 10 }),
    );
  });
});
