import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { hasPermission } from '../authorization/has-permission';
import { resolveRouteAccess } from '../authorization/route-access';
import type { AuthUser } from '../types/auth-user';

export const FORBIDDEN_MESSAGE = 'You do not have permission to do this.';

/** Runs after JwtAuthGuard. Routes with no decorator are denied. */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const access = resolveRouteAccess(this.reflector, context);
    if (access.isPublic || access.authenticatedOnly) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const user = request.user;

    if (access.superAdminOnly) {
      if (!user?.isSuperAdmin) throw new ForbiddenException(FORBIDDEN_MESSAGE);
      return true;
    }

    const requirement = access.requirement;
    if (!requirement) throw new ForbiddenException(FORBIDDEN_MESSAGE);

    if (!user || !hasPermission(user, requirement.module, requirement.action)) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    return true;
  }
}
