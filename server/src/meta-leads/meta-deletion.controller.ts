import { Controller, Get, Param } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import type { MetaDeletionStatus } from './meta-leads.types';
import { MetaWebhookService } from './meta-webhook.service';

/** The public status page's data for a Meta data deletion request (plan 28, 4.4). */
@Public()
@Controller('public/meta')
export class MetaDeletionController {
  constructor(private readonly webhook: MetaWebhookService) {}

  @Get('data-deletion/:code')
  status(@Param('code') code: string): Promise<MetaDeletionStatus> {
    return this.webhook.deletionStatus(code);
  }
}
