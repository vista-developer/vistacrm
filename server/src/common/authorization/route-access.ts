import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { IS_AUTHENTICATED_ONLY_KEY } from '../decorators/authenticated-only.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  REQUIRE_PERMISSION_KEY,
  type PermissionRequirement,
} from '../decorators/require-permission.decorator';
import { IS_SUPER_ADMIN_ONLY_KEY } from '../decorators/super-admin-only.decorator';

export type RouteAccess = {
  isPublic: boolean;
  authenticatedOnly: boolean;
  superAdminOnly: boolean;
  requirement: PermissionRequirement | undefined;
};

type ReflectTarget = Parameters<Reflector['get']>[1];

function read(reflector: Reflector, target: ReflectTarget): RouteAccess {
  return {
    isPublic:
      reflector.get<boolean | undefined>(IS_PUBLIC_KEY, target) === true,
    authenticatedOnly:
      reflector.get<boolean | undefined>(IS_AUTHENTICATED_ONLY_KEY, target) ===
      true,
    superAdminOnly:
      reflector.get<boolean | undefined>(IS_SUPER_ADMIN_ONLY_KEY, target) ===
      true,
    requirement: reflector.get<PermissionRequirement | undefined>(
      REQUIRE_PERMISSION_KEY,
      target,
    ),
  };
}

/**
 * Handler-first: if the handler carries any access decorator, only the
 * handler decides; otherwise the controller class does.
 */
export function resolveRouteAccess(
  reflector: Reflector,
  context: ExecutionContext,
): RouteAccess {
  const handler = read(reflector, context.getHandler());
  if (
    handler.isPublic ||
    handler.authenticatedOnly ||
    handler.superAdminOnly ||
    handler.requirement
  ) {
    return handler;
  }
  return read(reflector, context.getClass());
}
