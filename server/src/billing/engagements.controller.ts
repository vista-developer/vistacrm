import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { OnboardClientDto } from './dto/onboard-client.dto';
import { UpdateEngagementDto } from './dto/update-engagement.dto';
import { EngagementsService } from './engagements.service';
import type {
  DealEngagement,
  EngagementDetail,
  OnboardingStart,
} from './engagements.types';

const B = PermissionModule.BILLING;
const UUID = new ParseUUIDPipe({ version: '4' });

/** Routing and validation only; the service owns scope, state and money. */
@Controller()
export class EngagementsController {
  constructor(private readonly engagements: EngagementsService) {}

  // View is the route's floor; the service then needs BILLING create (to set up)
  // or edit (the change sheet reads the same data). There is no any-of decorator.
  @Get('deals/:dealId/onboarding')
  @RequirePermission(B, 'view')
  start(
    @CurrentUser() user: AuthUser,
    @Param('dealId', UUID) dealId: string,
  ): Promise<OnboardingStart> {
    return this.engagements.start(user, dealId);
  }

  @Post('deals/:dealId/engagement')
  @RequirePermission(B, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Param('dealId', UUID) dealId: string,
    @Body() dto: OnboardClientDto,
  ): Promise<EngagementDetail> {
    return this.engagements.create(user, dealId, dto);
  }

  @Get('deals/:dealId/engagement')
  @RequirePermission(B, 'view')
  forDeal(
    @CurrentUser() user: AuthUser,
    @Param('dealId', UUID) dealId: string,
  ): Promise<DealEngagement> {
    return this.engagements.forDeal(user, dealId);
  }

  @Get('engagements/:id')
  @RequirePermission(B, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<EngagementDetail> {
    return this.engagements.get(user, id);
  }

  @Patch('engagements/:id')
  @RequirePermission(B, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateEngagementDto,
    @Headers('if-match') version?: string,
  ): Promise<EngagementDetail> {
    return this.engagements.update(user, id, dto, version);
  }

  @Delete('engagements/:id')
  @HttpCode(200)
  @RequirePermission(B, 'delete')
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
    @Headers('if-match') version?: string,
  ): Promise<{ id: string }> {
    void dto;
    return this.engagements.cancel(user, id, version);
  }
}
