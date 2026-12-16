import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import type { CurrencyOptions } from './currencies';
import { CurrencyCodeDto } from './dto/currency-code.dto';
import { SettingsService } from './settings.service';
import type { CurrencySettings } from './settings.types';

@Controller('settings/currencies')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  // Declared before the ':code' route so "options" and "default" are never read as codes.
  @Get('options')
  @RequirePermission(PermissionModule.DEALS, 'view')
  options(@CurrentUser() user: AuthUser): Promise<CurrencyOptions> {
    return this.settings.options(user);
  }

  @Get()
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  get(@CurrentUser() user: AuthUser): Promise<CurrencySettings> {
    return this.settings.get(user);
  }

  @Post()
  @HttpCode(200)
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  add(
    @CurrentUser() user: AuthUser,
    @Body() dto: CurrencyCodeDto,
  ): Promise<CurrencySettings> {
    return this.settings.add(user, dto.code);
  }

  @Put('default')
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  setDefault(
    @CurrentUser() user: AuthUser,
    @Body() dto: CurrencyCodeDto,
  ): Promise<CurrencySettings> {
    return this.settings.setDefault(user, dto.code);
  }

  @Delete(':code')
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  remove(
    @CurrentUser() user: AuthUser,
    @Param() params: CurrencyCodeDto,
  ): Promise<CurrencySettings> {
    return this.settings.remove(user, params.code);
  }
}
