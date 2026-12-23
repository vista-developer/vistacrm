import 'reflect-metadata';
import { PermissionModule } from '../generated/prisma/client';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { ProformasController } from './proformas.controller';

function requirement(method: string): unknown {
  const handler = (
    ProformasController.prototype as unknown as Record<string, unknown>
  )[method];
  return Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler as object);
}

describe('period proforma settings routes (plan 23)', () => {
  it.each(['getPeriodSettings', 'savePeriodSettings'])(
    '%s needs PROFORMAS configure',
    (method) => {
      expect(requirement(method)).toEqual({
        module: PermissionModule.PROFORMAS,
        action: 'configure',
      });
    },
  );
});
