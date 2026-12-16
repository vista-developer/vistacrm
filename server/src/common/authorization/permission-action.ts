import { PermissionModule } from '../../generated/prisma/client';
import type { PermissionFlags } from '../types/auth-user';

export type PermissionAction = keyof PermissionFlags;

/** Capability flag names in matrix order. */
export const PERMISSION_ACTIONS: readonly PermissionAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'import',
  'export',
  'assign',
  'send',
  'configure',
];

/** Every permission module in enum order; never hardcode the list elsewhere. */
export const PERMISSION_MODULES: readonly PermissionModule[] =
  Object.values(PermissionModule);

export const MODULE_COUNT: number = PERMISSION_MODULES.length;
