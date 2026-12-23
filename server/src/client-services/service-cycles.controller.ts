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
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import type {
  Paginated,
  ServiceBoard,
  ServiceWorkCard,
  ServiceWorkDetail,
  ServiceWorkHistory,
  ServiceWorkSummary,
} from './client-services.types';
import {
  AssignServiceCycleDto,
  ChangeDueDateDto,
  ListServiceCyclesDto,
  MoveServiceCycleDto,
  ServiceBoardDto,
  ServiceWorkFiltersDto,
  ServiceWorkHistoryDto,
  UpdateServiceCycleDto,
} from './dto/service-cycle.dto';
import { ServiceCyclesService } from './service-cycles.service';

const CS = PermissionModule.CLIENT_SERVICES;
const UUID = new ParseUUIDPipe({ version: '4' });

/** Routing and validation only; the service owns scope and state. */
@Controller('service-cycles')
export class ServiceCyclesController {
  constructor(private readonly work: ServiceCyclesService) {}

  @Get()
  @RequirePermission(CS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListServiceCyclesDto,
  ): Promise<Paginated<ServiceWorkCard>> {
    return this.work.list(user, query);
  }

  // Static paths come before ':id'.
  @Get('board')
  @RequirePermission(CS, 'view')
  board(
    @CurrentUser() user: AuthUser,
    @Query() query: ServiceBoardDto,
  ): Promise<ServiceBoard> {
    return this.work.board(user, query);
  }

  @Get('summary')
  @RequirePermission(CS, 'view')
  summary(
    @CurrentUser() user: AuthUser,
    @Query() query: ServiceWorkFiltersDto,
  ): Promise<ServiceWorkSummary> {
    return this.work.summary(user, query);
  }

  @Get(':id')
  @RequirePermission(CS, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<ServiceWorkDetail> {
    return this.work.get(user, id);
  }

  @Get(':id/history')
  @RequirePermission(CS, 'view')
  history(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Query() query: ServiceWorkHistoryDto,
  ): Promise<ServiceWorkHistory> {
    return this.work.history(user, id, query);
  }

  @Patch(':id/status')
  @RequirePermission(CS, 'edit')
  move(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: MoveServiceCycleDto,
    @Headers('if-match') version?: string,
  ): Promise<ServiceWorkDetail> {
    return this.work.move(user, id, dto, version);
  }

  @Patch(':id')
  @RequirePermission(CS, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateServiceCycleDto,
    @Headers('if-match') version?: string,
  ): Promise<ServiceWorkDetail> {
    return this.work.update(user, id, dto, version);
  }

  @Post(':id/assign')
  @RequirePermission(CS, 'assign')
  assign(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: AssignServiceCycleDto,
    @Headers('if-match') version?: string,
  ): Promise<ServiceWorkDetail> {
    return this.work.assign(user, id, dto, version);
  }

  @Patch(':id/due-date')
  @RequirePermission(CS, 'assign')
  changeDueDate(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: ChangeDueDateDto,
    @Headers('if-match') version?: string,
  ): Promise<ServiceWorkDetail> {
    return this.work.changeDueDate(user, id, dto, version);
  }
}
