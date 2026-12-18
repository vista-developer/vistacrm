import { Injectable, Logger } from '@nestjs/common';
import { NOTIFICATION_BODY_MAX_LENGTH } from '../../common/constants';
import { NotificationsService } from '../../notifications/notifications.service';
import type { ReminderChannel } from '../../generated/prisma/client';
import type {
  ChannelContext,
  NotificationChannel,
  Recipient,
  ReminderMessage,
} from '../reminder.types';

/**
 * In the app: one `Notification` row. `ON CONFLICT (userId, dedupeKey) DO
 * NOTHING` inside the service means a retry never makes a second one.
 */
@Injectable()
export class InAppChannel implements NotificationChannel {
  readonly channel: ReminderChannel = 'IN_APP';
  private readonly logger = new Logger(InAppChannel.name);

  constructor(private readonly notifications: NotificationsService) {}

  async send(
    message: ReminderMessage,
    recipient: Recipient,
    context: ChannelContext,
  ): Promise<void> {
    const lines =
      message.more > 0
        ? [...message.lines, `and ${message.more} more`]
        : message.lines;
    const created = await this.notifications.create({
      companyId: recipient.companyId,
      userId: recipient.id,
      kind: context.kind,
      title: message.title,
      body: lines.join('\n').slice(0, NOTIFICATION_BODY_MAX_LENGTH),
      link: message.link,
      dedupeKey: context.dedupeKey,
    });
    if (!created) {
      this.logger.log(
        `[reminders:inApp] already shown recipient=${recipient.id}`,
      );
    }
  }
}
