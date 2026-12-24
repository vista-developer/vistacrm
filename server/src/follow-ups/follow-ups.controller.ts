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
  StreamableFile,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ExportCount } from '../common/export/export-columns';
import { sendExportFile } from '../common/export/export-response';
import { ExportFollowUpsDto } from './dto/export-follow-ups.dto';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { PermissionModule } from '../generated/prisma/client';
import type { AssigneeOption } from '../users/users.types';
import {
  CompleteFollowUpDto,
  CreateFollowUpDto,
  FollowUpAssigneesDto,
  FollowUpStatusDto,
  ListFollowUpsDto,
  RecordFollowUpsDto,
  UpdateFollowUpDto,
} from './dto/follow-up-fields.dto';
import { FollowUpsService } from './follow-ups.service';
import type {
  CompleteResult,
  FollowUpItem,
  RecordFollowUps,
} from './follow-ups.types';

const UUID_V4 = new ParseUUIDPipe({ version: '4' });

/** Full paths, because the plan routes hang under a lead. Fixed paths come before `:id`. */
@Controller()
export class FollowUpsController {
  constructor(private readonly followUps: FollowUpsService) {}

  @Get('follow-ups')
  @RequirePermission(PermissionModule.TASKS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListFollowUpsDto,
  ): Promise<Paginated<FollowUpItem>> {
    return this.followUps.list(user, query);
  }

  // Declared before ':id' so "export" is never read as an id.
  @Get('follow-ups/export/count')
  @RequirePermission(PermissionModule.TASKS, 'export')
  exportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportFollowUpsDto,
  ): Promise<ExportCount> {
    return this.followUps.exportCount(user, query);
  }

  @Get('follow-ups/export')
  @RequirePermission(PermissionModule.TASKS, 'export')
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportFollowUpsDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.followUps.exportFile(user, query),
      response,
    );
  }

  @Get('follow-ups/for-record')
  @RequirePermission(PermissionModule.TASKS, 'view')
  forRecord(
    @CurrentUser() user: AuthUser,
    @Query() query: RecordFollowUpsDto,
  ): Promise<RecordFollowUps> {
    return this.followUps.forRecord(user, query);
  }

  @Get('follow-ups/assignee-options')
  @RequirePermission(PermissionModule.TASKS, 'assign')
  assigneeOptions(
    @CurrentUser() user: AuthUser,
    @Query() query: FollowUpAssigneesDto,
  ): Promise<Paginated<AssigneeOption>> {
    return this.followUps.assigneeOptions(user, query);
  }

  @Post('follow-ups')
  @RequirePermission(PermissionModule.TASKS, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateFollowUpDto,
  ): Promise<FollowUpItem> {
    return this.followUps.create(user, dto);
  }

  @Patch('follow-ups/:id')
  @RequirePermission(PermissionModule.TASKS, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Body() dto: UpdateFollowUpDto,
  ): Promise<FollowUpItem> {
    return this.followUps.update(user, id, dto);
  }

  @Post('follow-ups/:id/complete')
  @HttpCode(200)
  @RequirePermission(PermissionModule.TASKS, 'edit')
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Body() dto: CompleteFollowUpDto,
  ): Promise<CompleteResult> {
    return this.followUps.complete(user, id, dto);
  }

  @Patch('follow-ups/:id/status')
  @RequirePermission(PermissionModule.TASKS, 'edit')
  setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Body() dto: FollowUpStatusDto,
  ): Promise<FollowUpItem> {
    return this.followUps.setStatus(user, id, dto.status);
  }

  @Delete('follow-ups/:id')
  @HttpCode(200)
  @RequirePermission(PermissionModule.TASKS, 'delete')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<{ id: string }> {
    void dto;
    return this.followUps.remove(user, id);
  }

  @Post('leads/:id/follow-up-plan')
  @HttpCode(200)
  @RequirePermission(PermissionModule.TASKS, 'create')
  startPlan(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<{ started: true }> {
    void dto;
    return this.followUps.startPlan(user, id);
  }

  @Post('leads/:id/follow-up-plan/stop')
  @HttpCode(200)
  @RequirePermission(PermissionModule.TASKS, 'edit')
  stopPlan(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID_V4) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<{ stopped: true }> {
    void dto;
    return this.followUps.stopPlan(user, id);
  }
}
