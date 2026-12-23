import { Injectable } from '@nestjs/common';
import { MailService } from '../../mail/mail.service';
import { documentReminderEmail } from '../../mail/templates/document-request.template';
import { paymentReminderEmail } from '../../mail/templates/payment-reminder.template';
import type {
  ClientChannel,
  ClientReminderMessage,
  ContactRecipient,
} from '../reminder.types';

/**
 * By email, to a client contact, through `MailService` and the fixed template
 * of the message (payment reminders, plan 23; document requests, plan 25).
 * Nobody is in copy and nothing is attached. A throw goes to the dispatcher,
 * which reads `mailOutcome` and never sends it twice when the result is unknown.
 */
@Injectable()
export class ClientEmailChannel implements ClientChannel {
  constructor(private readonly mail: MailService) {}

  async send(
    message: ClientReminderMessage,
    contact: ContactRecipient,
  ): Promise<void> {
    if (contact.email === null) throw new Error('NoAddress');
    await this.mail.send({
      to: contact.email,
      ...this.compose(message, contact),
      ...(message.replyTo === null ? {} : { replyTo: message.replyTo }),
    });
  }

  private compose(
    message: ClientReminderMessage,
    contact: ContactRecipient,
  ): { subject: string; text: string; html: string } {
    switch (message.template) {
      case 'PAYMENT_REMINDER':
        return paymentReminderEmail(message, contact.name);
      case 'DOCUMENT_REQUEST':
        return documentReminderEmail(message, contact.name);
      default: {
        const unreachable: never = message;
        return unreachable;
      }
    }
  }
}
