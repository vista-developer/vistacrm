import {
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { OnlinePaymentsService } from './online-payments.service';

/**
 * The provider's webhook (plan 19b, 4.3). It has no DTO on purpose: the
 * signature over the raw bytes is the validation, and the service verifies it
 * before anything else. Not throttled. Answers 200 for every event it
 * understood, including ones that are not ours; 400, 404 or 500 otherwise.
 */
@Public()
@Controller('webhooks')
export class StripeWebhookController {
  constructor(private readonly payments: OnlinePaymentsService) {}

  @Post('stripe')
  @HttpCode(200)
  async receive(
    @Req() request: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ): Promise<{ received: true }> {
    await this.payments.handleWebhook(request.rawBody, signature);
    return { received: true };
  }
}
