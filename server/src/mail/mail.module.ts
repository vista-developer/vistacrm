import { Module } from '@nestjs/common';
import { readSmtpConfig } from '../common/config/env';
import { SMTP_CONFIG } from './mail.constants';
import { MailService } from './mail.service';

@Module({
  providers: [
    // Problems were already reported by validateEnv at startup.
    { provide: SMTP_CONFIG, useFactory: () => readSmtpConfig(process.env) },
    MailService,
  ],
  exports: [MailService],
})
export class MailModule {}
