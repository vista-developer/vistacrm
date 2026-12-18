import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { NotificationsService } from './notifications.service';
import type {
  NotificationItem,
  UnreadNotifications,
} from './notifications.types';

/** Every route is the caller's own notifications; there is no permission row. */
@Controller('notifications')
@AuthenticatedOnly()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListNotificationsDto,
  ): Promise<Paginated<NotificationItem>> {
    return this.notifications.list(user, query);
  }

  // Fixed paths come before ':id'.
  @Get('unread-count')
  unreadCount(@CurrentUser() user: AuthUser): Promise<UnreadNotifications> {
    return this.notifications.unreadCount(user);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(
    @Body() _dto: EmptyBodyDto,
    @CurrentUser() user: AuthUser,
  ): Promise<{ count: number }> {
    return this.notifications.markAllRead(user);
  }

  @Post(':id/read')
  @HttpCode(200)
  read(
    @Body() _dto: EmptyBodyDto,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationItem> {
    return this.notifications.markRead(user, id);
  }
}
