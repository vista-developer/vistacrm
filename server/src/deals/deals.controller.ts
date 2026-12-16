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
} from '@nestjs/common';
import type { HistoryItem } from '../audit/audit.types';
import { HistoryQueryDto } from '../audit/dto/history-query.dto';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  CreateDealDto,
  MoveDealStageDto,
  UpdateDealDto,
} from './dto/deal-fields.dto';
import { DealBoardDto, ListDealsDto } from './dto/list-deals.dto';
import { DealsService } from './deals.service';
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

  @Get(':id/history')
  @RequirePermission(PermissionModule.DEALS, 'view')
  history(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query() query: HistoryQueryDto,
  ): Promise<Paginated<HistoryItem>> {
    return this.deals.history(user, id, query);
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
