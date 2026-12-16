import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { CreateTeamDto } from './dto/create-team.dto';
import { ListTeamsDto } from './dto/list-teams.dto';
import { SetTeamMembersDto } from './dto/set-team-members.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { TeamsService } from './teams.service';
import type { Paginated, TeamDetail, TeamSummary } from './users.types';

@Controller('teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @RequirePermission(PermissionModule.USERS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListTeamsDto,
  ): Promise<Paginated<TeamSummary>> {
    return this.teams.list(user, query);
  }

  @Get(':id')
  @RequirePermission(PermissionModule.USERS, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamDetail> {
    return this.teams.get(user, id);
  }

  @Post()
  @RequirePermission(PermissionModule.USERS, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateTeamDto,
  ): Promise<TeamDetail> {
    return this.teams.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission(PermissionModule.USERS, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTeamDto,
  ): Promise<TeamDetail> {
    return this.teams.update(user, id, dto);
  }

  @Put(':id/members')
  @RequirePermission(PermissionModule.USERS, 'edit')
  setMembers(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetTeamMembersDto,
  ): Promise<TeamDetail> {
    return this.teams.setMembers(user, id, dto);
  }

  @Delete(':id')
  @RequirePermission(PermissionModule.USERS, 'delete')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ id: string }> {
    return this.teams.remove(user, id);
  }
}
