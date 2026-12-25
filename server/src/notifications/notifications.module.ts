import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { validateEnv } from '../common/config/env';
import { PushTestThrottlerGuard } from '../common/guards/push-test-throttler.guard';
import { UsersModule } from '../users/users.module';
import { LiveSessionsService } from './live/live-sessions.service';
import { NotificationFeedService } from './live/notification-feed.service';
import { NotificationsGateway } from './live/notifications.gateway';
import { NotificationPreferencesController } from './notification-preferences.controller';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PushDevicesService } from './push/push-devices.service';
import { PUSH_CONFIG } from './push/push.constants';
import { PushController } from './push/push.controller';
import { PushService } from './push/push.service';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [
    NotificationsController,
    PushController,
    NotificationPreferencesController,
  ],
  providers: [
    NotificationsService,
    NotificationPreferencesService,
    NotificationsGateway,
    LiveSessionsService,
    NotificationFeedService,
    PushDevicesService,
    PushService,
    PushTestThrottlerGuard,
    {
      provide: PUSH_CONFIG,
      useFactory: () => validateEnv(process.env).push,
    },
  ],
  exports: [NotificationsService, NotificationPreferencesService],
})
export class NotificationsModule {}
