import { Body, Controller, Get, Put } from '@nestjs/common';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';
import { NotificationPreferencesService } from './notification-preferences.service';
import type { NotificationPreferences } from './notifications.types';

/** Plan 28c, 4.2. The caller's own settings; there is no permission row. */
@Controller('notifications/preferences')
@AuthenticatedOnly()
export class NotificationPreferencesController {
  constructor(private readonly preferences: NotificationPreferencesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<NotificationPreferences> {
    return this.preferences.list(user);
  }

  @Put()
  update(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreferences> {
    return this.preferences.update(user, dto);
  }
}
