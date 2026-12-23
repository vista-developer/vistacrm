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
