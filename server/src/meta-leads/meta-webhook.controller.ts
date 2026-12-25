import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
  StreamableFile,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { CLIENT_URL } from '../auth/auth.tokens';
import { Public } from '../common/decorators/public.decorator';
import { MetaSignedRequestDto } from './dto/meta-signed-request.dto';
import { MetaWebhookService } from './meta-webhook.service';

/**
 * Meta's callbacks (plan 28, 4.4). Public and not throttled. The delivery has
 * no DTO on purpose, like the Stripe webhook: the signature over the raw bytes
 * is the validation and the service checks it before anything else.
 */
@Public()
@Controller('webhooks/meta')
export class MetaWebhookController {
  constructor(
    private readonly webhook: MetaWebhookService,
    @Inject(CLIENT_URL) private readonly clientUrl: string,
  ) {}

  // The challenge is answered bare, so no envelope: a StreamableFile.
  @Get()
  verify(@Query() query: Record<string, unknown>): StreamableFile {
    const challenge = this.webhook.verify(query);
    return new StreamableFile(Buffer.from(challenge, 'utf8'), {
      type: 'text/plain; charset=utf-8',
    });
  }

  @Post()
  @HttpCode(200)
  async receive(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature?: string,
  ): Promise<{ received: true }> {
    await this.webhook.receive(request.rawBody, signature);
    return { received: true };
  }

  @Post('deauthorize')
  @HttpCode(200)
  async deauthorize(
    @Body() dto: MetaSignedRequestDto,
  ): Promise<{ received: true }> {
    await this.webhook.deauthorize(dto.signed_request);
    return { received: true };
  }

  // Meta requires the bare JSON object, so no envelope.
  @Post('data-deletion')
  @HttpCode(200)
  async dataDeletion(
    @Body() dto: MetaSignedRequestDto,
  ): Promise<StreamableFile> {
    const { code } = await this.webhook.deleteData(dto.signed_request);
    const body = {
      url: `${this.clientUrl}/data-deletion?code=${code}`,
      confirmation_code: code,
    };
    return new StreamableFile(Buffer.from(JSON.stringify(body), 'utf8'), {
      type: 'application/json',
    });
  }
}
