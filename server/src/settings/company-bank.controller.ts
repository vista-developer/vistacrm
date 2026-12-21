import { Body, Controller, Get, Put } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { SaveCompanyBankDto } from './dto/company-bank.dto';
import { SettingsService } from './settings.service';
import type { CompanyBank } from './settings.types';

/** Bank details printed on proformas (plan 20, 4.1). Routing and validation only. */
@Controller('settings/company-bank')
export class CompanyBankController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  get(@CurrentUser() user: AuthUser): Promise<CompanyBank> {
    return this.settings.getCompanyBank(user);
  }

  @Put()
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveCompanyBankDto,
  ): Promise<CompanyBank> {
    return this.settings.saveCompanyBank(user, dto);
  }
}
