import { SetMetadata } from '@nestjs/common';

export const IS_SUPER_ADMIN_ONLY_KEY = 'isSuperAdminOnly';

/** Only a Super Admin may call this route; no module permission is consulted. */
export const SuperAdminOnly = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_SUPER_ADMIN_ONLY_KEY, true);
