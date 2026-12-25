import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { CLIENT_URL } from '../auth/auth.tokens';
import { validateEnv } from '../common/config/env';
import { LeadSourcesModule } from '../lead-sources/lead-sources.module';
import { LeadsModule } from '../leads/leads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';
import { MetaAlertsService } from './meta-alerts.service';
import { MetaDeletionController } from './meta-deletion.controller';
import { META_GRAPH } from './meta-graph';
import { MetaGraphClient } from './meta-graph.client';
import { MetaIntakeService } from './meta-intake.service';
import { MetaLeadsController } from './meta-leads.controller';
import { MetaLeadsService } from './meta-leads.service';
import { META_CONFIG } from './meta-leads.tokens';
import { MetaWebhookController } from './meta-webhook.controller';
import { MetaWebhookService } from './meta-webhook.service';

/**
 * Meta lead ads (plan 28). Writes leads only through `LeadsService`, checks
 * owners through `UsersService`, and never reads another module's tables. The
 * five Meta variables set together switch it on; without them it is off.
 */
@Module({
  imports: [
    PrismaModule,
    AuditModule,
    UsersModule,
    LeadSourcesModule,
    LeadsModule,
    NotificationsModule,
  ],
  controllers: [
    MetaLeadsController,
    MetaWebhookController,
    MetaDeletionController,
  ],
  providers: [
    MetaLeadsService,
    MetaWebhookService,
    MetaIntakeService,
    MetaAlertsService,
    {
      provide: CLIENT_URL,
      useFactory: () => validateEnv(process.env).clientUrl,
    },
    {
      provide: META_CONFIG,
      useFactory: () => validateEnv(process.env).meta,
    },
    {
      provide: META_GRAPH,
      useFactory: () => new MetaGraphClient(validateEnv(process.env).meta),
    },
  ],
})
export class MetaLeadsModule {}
