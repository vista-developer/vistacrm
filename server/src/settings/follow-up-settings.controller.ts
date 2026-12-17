import { Body, Controller, Get, Put } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { FollowUpPlanDto } from './dto/follow-up-plan.dto';
import { SettingsService } from './settings.service';
import type { FollowUpPlanSettings } from './settings.types';

@Controller('settings/follow-ups')
export class FollowUpSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  get(@CurrentUser() user: AuthUser): Promise<FollowUpPlanSettings> {
    return this.settings.getFollowUpPlan(user);
  }

  @Put()
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: FollowUpPlanDto,
  ): Promise<FollowUpPlanSettings> {
    return this.settings.saveFollowUpPlan(user, dto);
  }
}
