import {
  ConflictException,
  HttpException,
  InternalServerErrorException,
  type Logger,
} from '@nestjs/common';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import { Prisma } from '../generated/prisma/client';
import { scopeUserIds } from '../common/authorization/owner-scope';
import type { PermissionModule } from '../generated/prisma/client';

export const MSG_VERSION_REQUIRED = 'Reload and try again';
export const MSG_STALE = 'Someone changed this. Reload and try again';
export const MSG_BUSY = 'This is being changed right now. Try again';
export const MSG_ASSIGNEE = 'Choose someone who works on client services';

/** A write time that is always after the stored one: `If-Match` compares it. */
export function bump(previous: Date): Date {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}

/**
 * Maps a failure to the HTTP error the caller sees; never a database message.
 * `duplicate` words a unique-key clash.
 */
export function toHttpError(
  logger: Logger,
  method: string,
  error: unknown,
  fallback: string,
  duplicate: string,
): HttpException {
  if (error instanceof HttpException) return error;
  if (hasCode(error, 'P2002')) {
    logger.warn(
      `[client-services:${method}] unique conflict on ${p2002Targets(error).join(',') || 'unknown'}`,
    );
    return new ConflictException(duplicate);
  }
  if (hasCode(error, 'P2003') || isDeadlock(error)) {
    logger.warn(`[client-services:${method}] ${describeError(error)}`);
    return new ConflictException(MSG_BUSY);
  }
  logger.error(`[client-services:${method}] ${describeError(error)}`);
  return new InternalServerErrorException(fallback);
}

/**
 * SQL for "the assignee is in the reader's scope" on a raw query; nothing for
 * Company scope. `column` is a quoted column such as `"assigneeId"`.
 */
export function assigneeScopeSql(
  user: AuthUser,
  module: PermissionModule,
  column: Prisma.Sql,
): Prisma.Sql {
  const ids = scopeUserIds(user, module);
  if (ids === null) return Prisma.empty;
  if (ids.length === 0) return Prisma.sql`AND FALSE`;
  return Prisma.sql`AND ${column} IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`;
}
