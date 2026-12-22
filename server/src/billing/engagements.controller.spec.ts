import 'reflect-metadata';
import { PermissionModule } from '../generated/prisma/client';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { ClientsController } from '../clients/clients.controller';
import { EngagementsController } from './engagements.controller';

function requirement(
  controller: { prototype: object },
  method: string,
): unknown {
  const handler = (controller.prototype as Record<string, unknown>)[method];
  return Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler as object);
}

describe('route permissions of feature 21', () => {
  it.each([
    ['start', PermissionModule.BILLING, 'view'],
    ['create', PermissionModule.BILLING, 'create'],
    ['forDeal', PermissionModule.BILLING, 'view'],
    ['get', PermissionModule.BILLING, 'view'],
    ['update', PermissionModule.BILLING, 'edit'],
    ['cancel', PermissionModule.BILLING, 'delete'],
  ])('engagements %s needs %s %s', (method, module, action) => {
    expect(requirement(EngagementsController, method)).toEqual({
      module,
      action,
    });
  });

  it.each([
    ['list', PermissionModule.ACCOUNTS, 'view'],
    ['get', PermissionModule.ACCOUNTS, 'view'],
    ['engagements', PermissionModule.BILLING, 'view'],
  ])('clients %s needs %s %s', (method, module, action) => {
    expect(requirement(ClientsController, method)).toEqual({ module, action });
  });
});
