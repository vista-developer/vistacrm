import { Injectable } from '@nestjs/common';
import { MailService } from '../../mail/mail.service';
import { paymentReminderEmail } from '../../mail/templates/payment-reminder.template';
import type {
  ClientChannel,
  ClientReminderMessage,
  ContactRecipient,
} from '../reminder.types';

/**
 * By email, to a client contact, through `MailService` and the fixed
 * payment-reminder template (plan 23, 5.1). Nobody is in copy and no PDF is
 * attached. A throw goes to the dispatcher, which reads `mailOutcome` and
 * never sends it twice when the result is unknown.
 */
@Injectable()
export class ClientEmailChannel implements ClientChannel {
  constructor(private readonly mail: MailService) {}

  async send(
    message: ClientReminderMessage,
    contact: ContactRecipient,
  ): Promise<void> {
    if (contact.email === null) throw new Error('NoAddress');
    const email = paymentReminderEmail(message, contact.name);
    await this.mail.send({
      to: contact.email,
      ...email,
      ...(message.replyTo === null ? {} : { replyTo: message.replyTo }),
    });
  }
}
