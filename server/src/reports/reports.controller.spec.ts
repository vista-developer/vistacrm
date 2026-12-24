import 'reflect-metadata';
import { PermissionModule } from '../generated/prisma/client';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { ReportsController } from './reports.controller';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

function requirement(method: string): unknown {
  const handler = (
    ReportsController.prototype as unknown as Record<string, unknown>
  )[method];
  return Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler as object);
}

describe('route permissions of the reports (plan 26 B)', () => {
  it.each(['sales', 'money', 'serviceWork'])(
    '%s needs exactly REPORTS view',
    (method) => {
      expect(requirement(method)).toEqual({
        module: PermissionModule.REPORTS,
        action: 'view',
      });
    },
  );

  it('has exactly these handlers', () => {
    expect(
      Object.getOwnPropertyNames(ReportsController.prototype).filter(
        (name) => name !== 'constructor',
      ),
    ).toEqual([
      'sales',
      'salesExportCount',
      'salesExport',
      'money',
      'moneyExportCount',
      'moneyExport',
      'serviceWork',
      'serviceWorkExportCount',
      'serviceWorkExport',
    ]);
  });
});

describe('report export routes (plan 27, B2.2)', () => {
  it.each([
    'salesExportCount',
    'salesExport',
    'moneyExportCount',
    'moneyExport',
    'serviceWorkExportCount',
    'serviceWorkExport',
  ])('%s needs REPORTS export', (method) => {
    expect(requirement(method)).toEqual({
      module: PermissionModule.REPORTS,
      action: 'export',
    });
  });
});
