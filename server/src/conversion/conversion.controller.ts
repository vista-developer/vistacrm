import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import type { ConversionRef, LeadDetail } from '../leads/leads.types';
import { ConvertLeadDto, ListLeadConversionsDto } from './conversion.dto';
import { ConversionService } from './conversion.service';

@Controller()
export class ConversionController {
  constructor(private readonly conversion: ConversionService) {}

  @Post('leads/:id/convert')
  @HttpCode(200)
  @RequirePermission('LEADS', 'edit')
  convert(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: ConvertLeadDto,
  ): Promise<LeadDetail> {
    return this.conversion.convert(user, id, body);
  }

  @Get('lead-conversions')
  @RequirePermission('LEADS', 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListLeadConversionsDto,
  ): Promise<Paginated<ConversionRef>> {
    return this.conversion.list(user, query);
  }
}
