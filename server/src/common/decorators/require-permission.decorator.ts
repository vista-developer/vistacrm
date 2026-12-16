import { SetMetadata } from '@nestjs/common';
import type { PermissionModule } from '../../generated/prisma/client';
import type { PermissionAction } from '../authorization/permission-action';

export const REQUIRE_PERMISSION_KEY = 'requirePermission';

export type PermissionRequirement = {
  module: PermissionModule;
  action: PermissionAction;
};

/** Route needs `action` on `module`; enforced by the global PermissionGuard. */
export const RequirePermission = (
  module: PermissionModule,
  action: PermissionAction,
): MethodDecorator & ClassDecorator =>
  SetMetadata<string, PermissionRequirement>(REQUIRE_PERMISSION_KEY, {
    module,
    action,
  });
