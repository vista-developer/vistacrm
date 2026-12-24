import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { ClientsController } from './clients.controller';
import { ClientsService } from './clients.service';

/** Read-only list and detail of companies that are clients (plan 21, 5.8). */
@Module({
  imports: [BillingModule],
  controllers: [ClientsController],
  providers: [ClientsService],
  exports: [ClientsService],
})
export class ClientsModule {}
