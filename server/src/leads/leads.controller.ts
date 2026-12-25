import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import type { ExportCount } from '../common/export/export-columns';
import { sendExportFile } from '../common/export/export-response';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { CheckLeadDuplicatesDto } from './dto/check-lead-duplicates.dto';
import { ExportLeadsDto } from './dto/export-leads.dto';
import { CreateLeadDto, UpdateLeadDto } from './dto/lead-fields.dto';
import { ListLeadsDto } from './dto/list-leads.dto';
import { LeadsService } from './leads.service';
import type {
  LeadDetail,
  LeadDuplicates,
  LeadListItem,
  Paginated,
} from './leads.types';

@Controller('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  @RequirePermission(PermissionModule.LEADS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListLeadsDto,
  ): Promise<Paginated<LeadListItem>> {
    return this.leads.list(user, query);
  }

  // Declared before ':id' so "export" is never read as an id.
  @Get('export/count')
  @RequirePermission(PermissionModule.LEADS, 'export')
  exportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportLeadsDto,
  ): Promise<ExportCount> {
    return this.leads.exportCount(user, query);
  }

  @Get('export')
  @RequirePermission(PermissionModule.LEADS, 'export')
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportLeadsDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(await this.leads.exportFile(user, query), response);
  }

  // Declared before ':id' so "duplicates" is never read as an id.
  @Get('duplicates')
  @RequirePermission(PermissionModule.LEADS, 'view')
  duplicates(
    @CurrentUser() user: AuthUser,
    @Query() query: CheckLeadDuplicatesDto,
  ): Promise<LeadDuplicates> {
    return this.leads.duplicates(user, query);
  }

  @Get(':id')
  @RequirePermission(PermissionModule.LEADS, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<LeadDetail> {
    return this.leads.get(user, id);
  }

  @Post()
  @RequirePermission(PermissionModule.LEADS, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateLeadDto,
  ): Promise<LeadDetail> {
    return this.leads.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission(PermissionModule.LEADS, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateLeadDto,
    @Headers('if-match') version?: string,
  ): Promise<LeadDetail> {
    return this.leads.update(user, id, dto, version);
  }

  @Post(':id/keep-owner')
  @HttpCode(200)
  @RequirePermission(PermissionModule.LEADS, 'assign')
  keepOwner(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<LeadDetail> {
    return this.leads.keepOwner(user, id);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission(PermissionModule.LEADS, 'delete')
  archive(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<LeadDetail> {
    return this.leads.archive(user, id);
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @RequirePermission(PermissionModule.LEADS, 'delete')
  unarchive(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<LeadDetail> {
    return this.leads.unarchive(user, id);
  }
}
