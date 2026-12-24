import 'reflect-metadata';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { PermissionModule } from '../generated/prisma/client';
import { ClientServicesController } from './client-services.controller';
import { ServiceCyclesController } from './service-cycles.controller';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

function requirement(controller: object, method: string): unknown {
  const handler = (controller as Record<string, unknown>)[method];
  return Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler as object);
}

describe('route permissions of feature 24', () => {
  it.each([
    ['list', 'view'],
    ['assigneeOptions', 'assign'],
    ['get', 'view'],
    ['add', 'create'],
    ['update', 'create'],
    ['assign', 'assign'],
    ['pause', 'delete'],
    ['resume', 'create'],
    ['end', 'delete'],
  ])('client-services %s needs CLIENT_SERVICES %s', (method, action) => {
    expect(requirement(ClientServicesController.prototype, method)).toEqual({
      module: PermissionModule.CLIENT_SERVICES,
      action,
    });
  });

  it.each([
    ['list', 'view'],
    ['board', 'view'],
    ['summary', 'view'],
    ['get', 'view'],
    ['history', 'view'],
    ['move', 'edit'],
    ['update', 'edit'],
    ['assign', 'assign'],
    ['changeDueDate', 'assign'],
    ['askForDocuments', 'send'],
    ['sendDocumentRequestAgain', 'send'],
    ['stopDocumentRequest', 'edit'],
  ])('service-cycles %s needs CLIENT_SERVICES %s', (method, action) => {
    expect(requirement(ServiceCyclesController.prototype, method)).toEqual({
      module: PermissionModule.CLIENT_SERVICES,
      action,
    });
  });

  it('has exactly these handlers', () => {
    const count = (controller: object): number =>
      Object.getOwnPropertyNames(controller).filter((n) => n !== 'constructor')
        .length;
    expect(count(ClientServicesController.prototype)).toBe(9);
    expect(count(ServiceCyclesController.prototype)).toBe(14);
  });
});
