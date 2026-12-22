import { Module } from '@nestjs/common';
import { CLIENT_URL } from '../auth/auth.tokens';
import { validateEnv } from '../common/config/env';
import { PrismaModule } from '../prisma/prisma.module';
import { BillingMoneyRegistry } from './billing-money.registry';
import { OnlinePaymentReconcileService } from './online-payment-reconcile.service';
import { OnlinePaymentsService } from './online-payments.service';
import { PAYMENT_GATEWAY } from './payment-gateway';
import { PaymentSubjectRegistry } from './payment-subject.registry';
import { OffGateway, StripeGateway } from './stripe.gateway';
import { StripeWebhookController } from './stripe-webhook.controller';

/**
 * Online payments (plan 19b, 5.2). Knows nothing about quotations: a payable
 * thing registers itself in `PaymentSubjectRegistry`. Imports only the
 * database; it never reads another module's tables.
 */
@Module({
  imports: [PrismaModule],
  controllers: [StripeWebhookController],
  providers: [
    PaymentSubjectRegistry,
    BillingMoneyRegistry,
    OnlinePaymentsService,
    OnlinePaymentReconcileService,
    {
      provide: CLIENT_URL,
      useFactory: () => validateEnv(process.env).clientUrl,
    },
    {
      provide: PAYMENT_GATEWAY,
      useFactory: () => {
        const stripe = validateEnv(process.env).stripe;
        return stripe === null ? new OffGateway() : new StripeGateway(stripe);
      },
    },
  ],
  exports: [
    OnlinePaymentsService,
    PaymentSubjectRegistry,
    BillingMoneyRegistry,
  ],
})
export class OnlinePaymentsModule {}
