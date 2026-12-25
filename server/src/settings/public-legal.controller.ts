import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { SettingsService } from './settings.service';
import type { PublicLegalEntity } from './settings.types';

/**
 * The firm's public contact details for the legal pages (plan 28, 4.4a). No
 * sign-in, no input, no logic: the service reads six profile fields. Cached by
 * the browser for five minutes.
 */
@Public()
@Controller('public')
export class PublicLegalController {
  constructor(private readonly settings: SettingsService) {}

  @Get('legal-entity')
  legalEntity(
    @Res({ passthrough: true }) response: Response,
  ): Promise<PublicLegalEntity> {
    response.setHeader('Cache-Control', 'public, max-age=300');
    return this.settings.publicLegalEntity();
  }
}
