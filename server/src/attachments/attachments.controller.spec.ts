import 'reflect-metadata';
import { PATH_METADATA } from '@nestjs/common/constants';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { PermissionModule } from '../generated/prisma/client';
import { ServiceCycleAttachmentsController } from './attachments.controller';

function requirement(method: string): unknown {
  const handler = (
    ServiceCycleAttachmentsController.prototype as Record<string, unknown>
  )[method];
  return Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler as object);
}

describe('files on service work (plan 24, Part B)', () => {
  it('lives under /service-cycles/:id/attachments', () => {
    expect(
      Reflect.getMetadata(PATH_METADATA, ServiceCycleAttachmentsController),
    ).toBe('service-cycles/:id/attachments');
  });

  it.each([
    ['list', 'view'],
    ['upload', 'edit'],
    ['file', 'view'],
    ['rename', 'edit'],
    ['remove', 'delete'],
  ])('%s needs CLIENT_SERVICES %s', (method, action) => {
    expect(requirement(method)).toEqual({
      module: PermissionModule.CLIENT_SERVICES,
      action,
    });
  });
});
