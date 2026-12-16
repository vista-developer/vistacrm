import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/types/auth-user';
import {
  HandOverDto,
  OwnedSummaryDto,
  ReassignRecordsDto,
} from './dto/ownership.dto';
import { OwnershipService } from './ownership.service';
import type {
  HandOverResult,
  OwnedSummary,
  ReassignResult,
} from './ownership.types';

@Controller('records')
@AuthenticatedOnly()
export class OwnershipController {
  constructor(private readonly ownership: OwnershipService) {}

  @Post('reassign')
  @HttpCode(200)
  reassign(
    @CurrentUser() user: AuthUser,
    @Body() dto: ReassignRecordsDto,
  ): Promise<ReassignResult> {
    return this.ownership.reassign(user, dto);
  }

  @Post('hand-over')
  @HttpCode(200)
  handOver(
    @CurrentUser() user: AuthUser,
    @Body() dto: HandOverDto,
  ): Promise<HandOverResult> {
    return this.ownership.handOver(user, dto);
  }

  @Get('owned-summary')
  ownedSummary(
    @CurrentUser() user: AuthUser,
    @Query() dto: OwnedSummaryDto,
  ): Promise<OwnedSummary> {
    return this.ownership.ownedSummary(user, dto.ownerId);
  }
}
