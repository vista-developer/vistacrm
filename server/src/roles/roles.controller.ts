import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SuperAdminOnly } from '../common/decorators/super-admin-only.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { CreateRoleDto } from './dto/create-role.dto';
import { ListRolesDto } from './dto/list-roles.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import type { Paginated, RoleDetail, RoleSummary } from './roles.types';
import { RolesService } from './roles.service';

@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @SuperAdminOnly()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListRolesDto,
  ): Promise<Paginated<RoleSummary>> {
    return this.roles.list(user, query);
  }

  @Get(':id')
  @SuperAdminOnly()
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RoleDetail> {
    return this.roles.get(user, id);
  }

  @Post()
  @SuperAdminOnly()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRoleDto,
  ): Promise<RoleDetail> {
    return this.roles.create(user, dto);
  }

  @Put(':id')
  @SuperAdminOnly()
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ): Promise<RoleDetail> {
    return this.roles.update(user, id, dto);
  }

  @Post(':id/default')
  @HttpCode(200)
  @SuperAdminOnly()
  makeDefault(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RoleDetail> {
    return this.roles.makeDefault(user, id);
  }

  @Delete(':id')
  @SuperAdminOnly()
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ id: string }> {
    return this.roles.remove(user, id);
  }
}
