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
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  CreateStageDto,
  OrderStagesDto,
  UpdateStageDto,
} from './dto/stage-fields.dto';
import { PipelinesService } from './pipelines.service';
import type { Pipeline, PipelineStage, StageRef } from './pipelines.types';

@Controller('pipelines')
export class PipelinesController {
  constructor(private readonly pipelines: PipelinesService) {}

  @Get('default')
  @RequirePermission(PermissionModule.DEALS, 'configure')
  getDefault(@CurrentUser() user: AuthUser): Promise<Pipeline> {
    return this.pipelines.getDefault(user);
  }

  // Current stages in order, for deal forms, filters and the board. The other
  // /pipelines routes keep Configure.
  @Get('default/stages')
  @RequirePermission(PermissionModule.DEALS, 'view')
  stageOptions(@CurrentUser() user: AuthUser): Promise<StageRef[]> {
    return this.pipelines.stageOptions(user);
  }

  @Post(':id/stages')
  @RequirePermission(PermissionModule.DEALS, 'configure')
  createStage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateStageDto,
  ): Promise<PipelineStage> {
    return this.pipelines.createStage(user, id, dto);
  }

  @Put(':id/stages/order')
  @HttpCode(200)
  @RequirePermission(PermissionModule.DEALS, 'configure')
  orderStages(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OrderStagesDto,
  ): Promise<Pipeline> {
    return this.pipelines.orderStages(user, id, dto);
  }

  @Patch(':id/stages/:stageId')
  @RequirePermission(PermissionModule.DEALS, 'configure')
  updateStage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: UpdateStageDto,
  ): Promise<PipelineStage> {
    return this.pipelines.updateStage(user, id, stageId, dto);
  }

  @Delete(':id/stages/:stageId')
  @HttpCode(200)
  @RequirePermission(PermissionModule.DEALS, 'configure')
  removeStage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stageId', ParseUUIDPipe) stageId: string,
  ): Promise<{ id: string }> {
    return this.pipelines.removeStage(user, id, stageId);
  }
}
