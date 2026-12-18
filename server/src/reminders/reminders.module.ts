import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { CLIENT_URL } from '../auth/auth.tokens';
import { validateEnv } from '../common/config/env';
import { MailModule } from '../mail/mail.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { EmailChannel } from './channels/email.channel';
import { InAppChannel } from './channels/in-app.channel';
import { ReminderDispatcherService } from './reminder-dispatcher.service';
import { ReminderPlannerService } from './reminder-planner.service';
import { ReminderRulesController } from './reminder-rules.controller';
import { ReminderRulesService } from './reminder-rules.service';
import { ReminderRegistry } from './reminder.registry';
import {
  NOTIFICATION_CHANNELS,
  type NotificationChannel,
} from './reminder.types';

/**
 * The reminder engine (plan 17). It imports Prisma (global), Mail,
 * Notifications, Settings, Users and Audit, and never a subject's module:
 * each subject registers its resolver with `ReminderRegistry`, the only thing
 * exported.
 */
@Module({
  imports: [
    AuditModule,
    MailModule,
    NotificationsModule,
    SettingsModule,
    UsersModule,
  ],
  controllers: [ReminderRulesController],
  providers: [
    ReminderRegistry,
    ReminderRulesService,
    ReminderPlannerService,
    ReminderDispatcherService,
    InAppChannel,
    EmailChannel,
    {
      provide: NOTIFICATION_CHANNELS,
      useFactory: (
        inApp: InAppChannel,
        email: EmailChannel,
      ): NotificationChannel[] => [inApp, email],
      inject: [InAppChannel, EmailChannel],
    },
    {
      provide: CLIENT_URL,
      useFactory: (): string => validateEnv(process.env).clientUrl,
    },
  ],
  exports: [ReminderRegistry],
})
export class RemindersModule {}
