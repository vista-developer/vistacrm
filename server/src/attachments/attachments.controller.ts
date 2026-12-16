import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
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
import { ATTACHMENT_MAX_BYTES } from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { AttachmentsService } from './attachments.service';
import type {
  LeadAttachment,
  Paginated,
  UploadedFileData,
} from './attachments.types';
import { DOWNLOAD_SAFETY_HEADERS } from './file-type';

/**
 * Memory storage, one file in the part named `file`, no other field. The
 * charset keeps Arabic and other non-Latin file names intact. Guards run
 * before this interceptor, so nobody without permission makes the server read
 * a file. Busboy fires its limit when the size equals `fileSize`, so the limit
 * is one byte above the maximum; the service refuses anything over the maximum.
 * A file over the limit ends as a 413 in the JSON envelope.
 */
export const UPLOAD_OPTIONS = {
  limits: { fileSize: ATTACHMENT_MAX_BYTES + 1, files: 1, fields: 0 },
  defParamCharset: 'utf8',
};

@Controller('leads/:leadId/attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get()
  @RequirePermission(PermissionModule.LEADS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Param('leadId', new ParseUUIDPipe({ version: '4' })) leadId: string,
  ): Promise<Paginated<LeadAttachment>> {
    return this.attachments.list(user, leadId);
  }

  @Post()
  @RequirePermission(PermissionModule.LEADS, 'edit')
  @UseInterceptors(FileInterceptor('file', UPLOAD_OPTIONS))
  upload(
    @CurrentUser() user: AuthUser,
    @Param('leadId', new ParseUUIDPipe({ version: '4' })) leadId: string,
    @Body() _dto: EmptyBodyDto,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<LeadAttachment> {
    return this.attachments.upload(user, leadId, file);
  }

  // The one route that answers with a file, not the JSON envelope.
  @Get(':attachmentId/file')
  @RequirePermission(PermissionModule.LEADS, 'view')
  async file(
    @CurrentUser() user: AuthUser,
    @Param('leadId', new ParseUUIDPipe({ version: '4' })) leadId: string,
    @Param('attachmentId', new ParseUUIDPipe({ version: '4' }))
    attachmentId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const download = await this.attachments.download(
      user,
      leadId,
      attachmentId,
    );
    for (const [name, value] of Object.entries(DOWNLOAD_SAFETY_HEADERS)) {
      response.setHeader(name, value);
    }
    response.setHeader('Content-Disposition', download.disposition);
    return new StreamableFile(download.stream, {
      type: download.contentType,
      length: download.size,
    });
  }

  @Delete(':attachmentId')
  @HttpCode(200)
  @RequirePermission(PermissionModule.LEADS, 'edit')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('leadId', new ParseUUIDPipe({ version: '4' })) leadId: string,
    @Param('attachmentId', new ParseUUIDPipe({ version: '4' }))
    attachmentId: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<{ id: string }> {
    void dto;
    return this.attachments.remove(user, leadId, attachmentId);
  }
}
