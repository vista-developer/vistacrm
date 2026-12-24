import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { AuditLogService } from './audit-log.service';
import type { AuditLogPage, AuditPersonOption } from './audit-log.types';
import { ListAuditLogDto } from './dto/list-audit-log.dto';

/** Routing only (plan 27, Part D). Read only: no edit, delete or export route. */
@Controller('audit-log')
export class AuditLogController {
  constructor(private readonly service: AuditLogService) {}

  @Get('people')
  @RequirePermission(PermissionModule.AUDIT_LOG, 'view')
  people(@CurrentUser() user: AuthUser): Promise<AuditPersonOption[]> {
    return this.service.people(user);
  }

  @Get()
  @RequirePermission(PermissionModule.AUDIT_LOG, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListAuditLogDto,
  ): Promise<AuditLogPage> {
    return this.service.list(user, query);
  }
}
