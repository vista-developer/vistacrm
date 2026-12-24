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
  StreamableFile,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ExportCount } from '../common/export/export-columns';
import { sendExportFile } from '../common/export/export-response';
import { ExportDealsDto } from './dto/export-deals.dto';
import { HistoryQueryDto } from '../audit/dto/history-query.dto';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  CreateDealDto,
  DealVatSplitDto,
  MoveDealStageDto,
  UpdateDealDto,
} from './dto/deal-fields.dto';
import { DealBoardDto, ListDealsDto } from './dto/list-deals.dto';
import { DealsService } from './deals.service';
import type { VatSplitResult } from '../catalog/catalog.types';
import type {
  DealBoard,
  DealDetail,
  DealListItem,
  DealStageMove,
  Paginated,
} from './deals.types';

@Controller('deals')
export class DealsController {
  constructor(private readonly deals: DealsService) {}

  @Get()
  @RequirePermission(PermissionModule.DEALS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListDealsDto,
  ): Promise<Paginated<DealListItem>> {
    return this.deals.list(user, query);
  }

  // Declared before ':id' so "board" is never read as an id.
  // Declared before ':id' so "export" is never read as an id.
  @Get('export/count')
  @RequirePermission(PermissionModule.DEALS, 'export')
  exportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportDealsDto,
  ): Promise<ExportCount> {
    return this.deals.exportCount(user, query);
  }

  @Get('export')
  @RequirePermission(PermissionModule.DEALS, 'export')
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportDealsDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(await this.deals.exportFile(user, query), response);
  }

  @Get('board')
  @RequirePermission(PermissionModule.DEALS, 'view')
  board(
    @CurrentUser() user: AuthUser,
    @Query() query: DealBoardDto,
  ): Promise<DealBoard> {
    return this.deals.board(user, query);
  }

  @Get(':id')
  @RequirePermission(PermissionModule.DEALS, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<DealDetail> {
    return this.deals.get(user, id);
  }

  @Get(':id/stage-history')
  @RequirePermission(PermissionModule.DEALS, 'view')
  stageHistory(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query() query: HistoryQueryDto,
  ): Promise<Paginated<DealStageMove>> {
    return this.deals.stageHistory(user, id, query);
  }

  // Pure calculation for the value fields; declared before the ':id' routes.
  @Post('vat-split')
  @HttpCode(200)
  @RequirePermission(PermissionModule.DEALS, 'view')
  vatSplit(
    @CurrentUser() user: AuthUser,
    @Body() dto: DealVatSplitDto,
  ): Promise<VatSplitResult> {
    return this.deals.previewVat(user, dto);
  }

  @Post()
  @RequirePermission(PermissionModule.DEALS, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateDealDto,
  ): Promise<DealDetail> {
    return this.deals.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission(PermissionModule.DEALS, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateDealDto,
    @Headers('if-match') version?: string,
  ): Promise<DealDetail> {
    return this.deals.update(user, id, dto, version);
  }

  @Patch(':id/stage')
  @RequirePermission(PermissionModule.DEALS, 'edit')
  moveStage(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: MoveDealStageDto,
    @Headers('if-match') version?: string,
  ): Promise<DealDetail> {
    return this.deals.moveStage(user, id, dto, version);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission(PermissionModule.DEALS, 'delete')
  archive(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<DealDetail> {
    return this.deals.archive(user, id);
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @RequirePermission(PermissionModule.DEALS, 'delete')
  unarchive(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<DealDetail> {
    return this.deals.unarchive(user, id);
  }
}
