import 'reflect-metadata';
import { PermissionModule } from '../generated/prisma/client';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { ReportsController } from './reports.controller';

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

  it('has exactly these three handlers', () => {
    expect(
      Object.getOwnPropertyNames(ReportsController.prototype).filter(
        (name) => name !== 'constructor',
      ),
    ).toEqual(['sales', 'money', 'serviceWork']);
  });
});
