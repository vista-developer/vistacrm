import { Inject, Injectable } from '@nestjs/common';
import { CLIENT_URL } from '../../auth/auth.tokens';
import type { ReminderChannel } from '../../generated/prisma/client';
import { MailService } from '../../mail/mail.service';
import { reminderEmail } from '../../mail/templates/reminder.template';
import type {
  NotificationChannel,
  Recipient,
  ReminderMessage,
} from '../reminder.types';

/**
 * By email, to the recipient's login address, through `MailService`. A failure
 * is thrown to the dispatcher, which records it and tries again later. At
 * least once: a crash between the mail server's answer and the `SENT` write
 * can send one email twice (accepted, plan 17, 5.4).
 */
@Injectable()
export class EmailChannel implements NotificationChannel {
  readonly channel: ReminderChannel = 'EMAIL';

  constructor(
    private readonly mail: MailService,
    @Inject(CLIENT_URL) private readonly clientUrl: string,
  ) {}

  async send(message: ReminderMessage, recipient: Recipient): Promise<void> {
    const email = reminderEmail(
      message,
      recipient.name,
      `${this.clientUrl}${message.link}`,
    );
    await this.mail.send({ to: recipient.email, ...email });
  }
}
