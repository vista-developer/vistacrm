import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { CompanySettingsDto } from './dto/company-settings.dto';
import { LOGO_UPLOAD_OPTIONS, LogoTooLargeInterceptor } from './logo-upload';
import { SettingsService } from './settings.service';
import type { CompanySettings, UploadedLogoFile } from './settings.types';

/** The logo is private: it is streamed here for the preview and nowhere else. */
const LOGO_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Disposition': 'inline',
};

@Controller('settings/company')
export class CompanySettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  get(@CurrentUser() user: AuthUser): Promise<CompanySettings> {
    return this.settings.getCompanySettings(user);
  }

  @Put()
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: CompanySettingsDto,
  ): Promise<CompanySettings> {
    return this.settings.saveCompanySettings(user, dto);
  }

  // Declared with the other logo routes; the paths differ from '' so order does not matter.
  @Put('logo')
  @HttpCode(200)
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  @UseInterceptors(
    LogoTooLargeInterceptor,
    FileInterceptor('file', LOGO_UPLOAD_OPTIONS),
  )
  uploadLogo(
    @CurrentUser() user: AuthUser,
    @Body() dto: EmptyBodyDto,
    @UploadedFile() file: UploadedLogoFile | undefined,
  ): Promise<CompanySettings> {
    void dto;
    return this.settings.uploadLogo(user, file);
  }

  @Delete('logo')
  @HttpCode(200)
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  removeLogo(
    @CurrentUser() user: AuthUser,
    @Body() dto: EmptyBodyDto,
  ): Promise<CompanySettings> {
    void dto;
    return this.settings.removeLogo(user);
  }

  // The one route here that answers with an image, not the JSON envelope.
  @Get('logo')
  @RequirePermission(PermissionModule.SETTINGS, 'configure')
  async logo(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const logo = await this.settings.openLogo(user);
    for (const [name, value] of Object.entries(LOGO_HEADERS)) {
      response.setHeader(name, value);
    }
    return new StreamableFile(logo.stream, {
      type: logo.contentType,
      length: logo.size,
    });
  }
}
