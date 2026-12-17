import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { ActivitiesService } from './activities.service';
import type { Timeline } from './activities.types';
import {
  CreateActivityDto,
  TimelineQueryDto,
  UpdateActivityDto,
} from './dto/activity-fields.dto';

const UUID_V4 = new ParseUUIDPipe({ version: '4' });

/**
 * Full paths, because the timelines hang under four different records. Each
 * timeline is gated by the record's own module, so someone without
 * ACTIVITIES.view still sees the record's changes (plan 14, section 4).
 */
@Controller()
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Get('leads/:id/timeline')
  @RequirePermission(PermissionModule.LEADS, 'view')
  leadTimeline(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Query() query: TimelineQueryDto,
  ): Promise<Timeline> {
    return this.activities.timeline(user, 'LEADS', id, query);
  }

  @Get('accounts/:id/timeline')
  @RequirePermission(PermissionModule.ACCOUNTS, 'view')
  accountTimeline(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Query() query: TimelineQueryDto,
  ): Promise<Timeline> {
    return this.activities.timeline(user, 'ACCOUNTS', id, query);
  }

  @Get('contacts/:id/timeline')
  @RequirePermission(PermissionModule.CONTACTS, 'view')
  contactTimeline(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Query() query: TimelineQueryDto,
  ): Promise<Timeline> {
    return this.activities.timeline(user, 'CONTACTS', id, query);
  }

  @Get('deals/:id/timeline')
  @RequirePermission(PermissionModule.DEALS, 'view')
  dealTimeline(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Query() query: TimelineQueryDto,
  ): Promise<Timeline> {
    return this.activities.timeline(user, 'DEALS', id, query);
  }

  @Post('activities')
  @RequirePermission(PermissionModule.ACTIVITIES, 'create')
  add(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateActivityDto,
  ): Promise<{ id: string }> {
    return this.activities.add(user, dto);
  }

  @Patch('activities/:id')
  @RequirePermission(PermissionModule.ACTIVITIES, 'edit')
  edit(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Body() dto: UpdateActivityDto,
  ): Promise<{ id: string }> {
    return this.activities.edit(user, id, dto);
  }

  @Delete('activities/:id')
  @HttpCode(200)
  @RequirePermission(PermissionModule.ACTIVITIES, 'edit')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<{ id: string }> {
    void dto;
    return this.activities.remove(user, id);
  }
}
