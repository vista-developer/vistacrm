import { Inject, Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { SmtpConfig } from '../common/config/env';
import { describeMailError } from '../common/errors/describe-error';
import {
  SMTP_CONNECTION_TIMEOUT_MS,
  SMTP_SOCKET_TIMEOUT_MS,
} from '../common/constants';
import { SMTP_CONFIG } from './mail.constants';
import { MailNotConfiguredError, type MailMessage } from './mail.types';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transport: Transporter | null = null;

  constructor(@Inject(SMTP_CONFIG) private readonly smtp: SmtpConfig | null) {}

  isConfigured(): boolean {
    return this.smtp !== null;
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.smtp) throw new MailNotConfiguredError();
    try {
      await this.getTransport(this.smtp).sendMail({
        from: this.smtp.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(message.attachments === undefined
          ? {}
          : { attachments: message.attachments }),
        ...(message.replyTo === undefined ? {} : { replyTo: message.replyTo }),
        ...(message.bcc === undefined ? {} : { bcc: message.bcc }),
      });
    } catch (error) {
      const domain = [
        ...new Set(
          message.to
            .split(',')
            .map((address) => address.trim().split('@')[1] ?? 'unknown'),
        ),
      ].join(', ');
      this.logger.error(
        `[mail:send] ${describeMailError(error)} (recipient domain: ${domain})`,
      );
      throw error;
    }
  }

  private getTransport(smtp: SmtpConfig): Transporter {
    this.transport ??= nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      requireTLS: !smtp.secure && process.env.NODE_ENV === 'production',
      ...(smtp.auth ? { auth: smtp.auth } : {}),
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    });
    return this.transport;
  }
}
