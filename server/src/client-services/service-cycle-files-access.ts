import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import { ownerScope } from '../common/authorization/owner-scope';
import { describeSafeError } from '../common/errors/describe-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const CS = PermissionModule.CLIENT_SERVICES;
const MSG_NOT_FOUND = 'Work not found';
const MSG_LOAD_FAILED = 'Failed to load the work';

/**
 * What the files module asks of a piece of service work (plan 24, Part B): the
 * same two calls the four record modules answer. The attachments module never
 * reads the work table itself. Work is never read-only: files may be added to
 * finished work, and a work row is never archived.
 */
@Injectable()
export class ServiceCycleFilesAccess {
  private readonly logger = new Logger(ServiceCycleFilesAccess.name);

  constructor(private readonly prisma: PrismaService) {}

  /** 403 without view; 404 when missing or out of the reader's assignee scope. */
  async assertCanView(
    user: AuthUser,
    id: string,
  ): Promise<{ readOnly: boolean; ownerId: string }> {
    if (!hasPermission(user, CS, 'view')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      const row = await this.prisma.serviceCycle.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: { assigneeId: true },
      });
      if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
      return { readOnly: false, ownerId: row.assigneeId };
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      if (error instanceof NotFoundException) throw error;
      this.logger.error(
        `[service-cycle-files:assertCanView] ${describeSafeError(error)}`,
      );
      throw new InternalServerErrorException(MSG_LOAD_FAILED);
    }
  }

  /**
   * Needs edit. Locks the work row FOR NO KEY UPDATE in the caller's
   * transaction (a rule that removes untouched work waits here, then checks for files again), and
   * reads it again in scope after the lock: 404 when out of scope.
   */
  async lockForChange(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<void> {
    if (!hasPermission(user, CS, 'edit')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const probe = await tx.serviceCycle.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { id: true },
    });
    if (probe === null) throw new NotFoundException(MSG_NOT_FOUND);
    await tx.$queryRaw`
      SELECT "id" FROM "ServiceCycle"
      WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
      FOR NO KEY UPDATE`;
    const row = await tx.serviceCycle.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { id: true },
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
  }

  private scopeWhere(user: AuthUser): Prisma.ServiceCycleWhereInput {
    return {
      companyId: user.companyId,
      ...ownerScope(user, CS, 'assigneeId'),
    };
  }
}
