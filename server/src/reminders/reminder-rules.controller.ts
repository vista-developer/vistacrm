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
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { PermissionModule } from '../generated/prisma/client';
import {
  CreateReminderRuleDto,
  ListReminderRulesDto,
  UpdateReminderRuleDto,
  VersionDto,
} from './dto/reminder-rule-fields.dto';
import { ReminderRulesService } from './reminder-rules.service';
import type { ReminderSubjectFacts } from './reminder.types';
import type { ReminderRuleItem } from './reminders.types';

@Controller('reminder-rules')
export class ReminderRulesController {
  constructor(private readonly rules: ReminderRulesService) {}

  @Get()
  @RequirePermission(PermissionModule.REMINDERS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListReminderRulesDto,
  ): Promise<Paginated<ReminderRuleItem>> {
    return this.rules.list(user, query);
  }

  /** What each subject's dialogs may offer: timings, roles and day ranges. */
  @Get('subjects')
  @RequirePermission(PermissionModule.REMINDERS, 'view')
  subjects(): ReminderSubjectFacts[] {
    return this.rules.subjects();
  }

  @Post()
  @RequirePermission(PermissionModule.REMINDERS, 'configure')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateReminderRuleDto,
  ): Promise<ReminderRuleItem> {
    return this.rules.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission(PermissionModule.REMINDERS, 'configure')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReminderRuleDto,
  ): Promise<ReminderRuleItem> {
    return this.rules.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  @RequirePermission(PermissionModule.REMINDERS, 'configure')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ): Promise<{ id: string }> {
    return this.rules.remove(user, id, dto);
  }
}
