import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import type { Paginated } from '../common/types/paginated';
import { PermissionModule } from '../generated/prisma/client';
import {
  BRAND_IMAGE_UPLOAD_OPTIONS,
  BrandImageTooLargeInterceptor,
} from './brand-image-upload';
import { BrandingService } from './branding.service';
import type { BrandImageItem, UploadedImageFile } from './branding.types';
import {
  ListBrandImagesDto,
  UploadBrandImageQueryDto,
} from './dto/brand-image.dto';

const Q = PermissionModule.QUOTATIONS;
const UUID = new ParseUUIDPipe({ version: '4' });

/** Images are private and immutable: cached by the browser, never sniffed. */
const IMAGE_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'private, max-age=86400, immutable',
  'X-Content-Type-Options': 'nosniff',
  'Content-Disposition': 'inline',
};

/** Routing and validation only; the service owns scope, checks and storage. */
@Controller('brand-images')
export class BrandImagesController {
  constructor(private readonly branding: BrandingService) {}

  @Get()
  @RequirePermission(Q, 'configure')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListBrandImagesDto,
  ): Promise<Paginated<BrandImageItem>> {
    return this.branding.list(user, query);
  }

  @Post()
  @RequirePermission(Q, 'configure')
  @UseInterceptors(
    BrandImageTooLargeInterceptor,
    FileInterceptor('file', BRAND_IMAGE_UPLOAD_OPTIONS),
  )
  upload(
    @CurrentUser() user: AuthUser,
    @Query() query: UploadBrandImageQueryDto,
    @Body() dto: EmptyBodyDto,
    @UploadedFile() file: UploadedImageFile | undefined,
  ): Promise<BrandImageItem> {
    void dto;
    return this.branding.upload(user, query.kind, file);
  }

  // The one route here that answers with an image, not the JSON envelope.
  @Get(':id/content')
  @RequirePermission(Q, 'configure')
  async content(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const image = await this.branding.open(user, id);
    for (const [name, value] of Object.entries(IMAGE_HEADERS)) {
      response.setHeader(name, value);
    }
    return new StreamableFile(image.stream, {
      type: image.contentType,
      length: image.size,
    });
  }

  @Delete(':id')
  @HttpCode(200)
  @RequirePermission(Q, 'configure')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<{ id: string }> {
    void dto;
    return this.branding.remove(user, id);
  }
}
