import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import type { AssigneeOption } from '../users/users.types';
import { ClientServiceManageService } from './client-service-manage.service';
import type { ClientServiceItem, Paginated } from './client-services.types';
import {
  AddClientServiceDto,
  AssignClientServiceDto,
  ClientServiceAssigneesDto,
  EndClientServiceDto,
  ListClientServicesDto,
  ResumeClientServiceDto,
  UpdateClientServiceDto,
} from './dto/client-service.dto';

const CS = PermissionModule.CLIENT_SERVICES;
const UUID = new ParseUUIDPipe({ version: '4' });

/** Routing and validation only; the service owns scope, state and locks. */
@Controller('client-services')
export class ClientServicesController {
  constructor(private readonly services: ClientServiceManageService) {}

  @Get()
  @RequirePermission(CS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListClientServicesDto,
  ): Promise<Paginated<ClientServiceItem>> {
    return this.services.list(user, query);
  }

  // Static paths come before ':id'.
  @Get('assignee-options')
  @RequirePermission(CS, 'assign')
  assigneeOptions(
    @CurrentUser() user: AuthUser,
    @Query() query: ClientServiceAssigneesDto,
  ): Promise<Paginated<AssigneeOption>> {
    return this.services.assigneeOptions(user, query);
  }

  @Get(':id')
  @RequirePermission(CS, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<ClientServiceItem> {
    return this.services.get(user, id);
  }

  @Post()
  @RequirePermission(CS, 'create')
  add(
    @CurrentUser() user: AuthUser,
    @Body() dto: AddClientServiceDto,
  ): Promise<ClientServiceItem> {
    return this.services.add(user, dto);
  }

  @Patch(':id')
  @RequirePermission(CS, 'create')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateClientServiceDto,
    @Headers('if-match') version?: string,
  ): Promise<ClientServiceItem> {
    return this.services.update(user, id, dto, version);
  }

  @Post(':id/assign')
  @RequirePermission(CS, 'assign')
  assign(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: AssignClientServiceDto,
    @Headers('if-match') version?: string,
  ): Promise<ClientServiceItem> {
    return this.services.assign(user, id, dto, version);
  }

  @Post(':id/pause')
  @RequirePermission(CS, 'delete')
  pause(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
    @Headers('if-match') version?: string,
  ): Promise<ClientServiceItem> {
    void dto;
    return this.services.pause(user, id, version);
  }

  @Post(':id/resume')
  @RequirePermission(CS, 'create')
  resume(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: ResumeClientServiceDto,
    @Headers('if-match') version?: string,
  ): Promise<ClientServiceItem> {
    return this.services.resume(user, id, dto, version);
  }

  @Post(':id/end')
  @RequirePermission(CS, 'delete')
  end(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EndClientServiceDto,
    @Headers('if-match') version?: string,
  ): Promise<ClientServiceItem> {
    return this.services.end(user, id, dto, version);
  }
}
