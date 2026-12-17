import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  type Type,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { moduleOf } from '../common/authorization/record-links';
import { ATTACHMENT_MAX_BYTES, type ReassignEntity } from '../common/constants';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { AttachmentsService } from './attachments.service';
import type {
  Paginated,
  RecordFile,
  UploadedFileData,
} from './attachments.types';
import { ListFilesDto, RenameFileDto } from './dto/file-fields.dto';
import { DOWNLOAD_SAFETY_HEADERS } from './file-type';

/**
 * Memory storage, one file in the part named `file`, no other field or part.
 * The limits are enforced while the request is read, so an oversized or
 * crowded request is stopped early. The charset keeps Arabic and other
 * non-Latin file names intact. Guards run before this interceptor, so nobody
 * without permission makes the server read a file. Busboy fires its limit when
 * the size equals `fileSize`, so the limit is one byte above the maximum; the
 * service refuses anything over the maximum. A file over the limit ends as a
 * 413 in the JSON envelope.
 */
export const UPLOAD_OPTIONS = {
  limits: {
    fileSize: ATTACHMENT_MAX_BYTES + 1,
    files: 1,
    fields: 0,
    parts: 2,
    headerPairs: 20,
  },
  defParamCharset: 'utf8',
};

function pathOf(entity: ReassignEntity): string {
  switch (entity) {
    case 'LEADS':
      return 'leads';
    case 'ACCOUNTS':
      return 'accounts';
    case 'CONTACTS':
      return 'contacts';
    case 'DEALS':
      return 'deals';
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

const UUID_V4 = new ParseUUIDPipe({ version: '4' });

/**
 * One controller class per record type, built here so `@RequirePermission`
 * stays a fixed value on every route. The five routes are the same under each
 * record; `:id` is always the file's home record (plan 16, section 4).
 */
export function attachmentsController(entity: ReassignEntity): Type<object> {
  const module = moduleOf(entity);

  @Controller(`${pathOf(entity)}/:id/attachments`)
  class RecordAttachmentsController {
    constructor(private readonly attachments: AttachmentsService) {}

    @Get()
    @RequirePermission(module, 'view')
    list(
      @CurrentUser() user: AuthUser,
      @Param('id', UUID_V4) id: string,
      @Query() query: ListFilesDto,
    ): Promise<Paginated<RecordFile>> {
      return this.attachments.list(user, entity, id, query);
    }

    @Post()
    @RequirePermission(module, 'edit')
    @UseInterceptors(FileInterceptor('file', UPLOAD_OPTIONS))
    upload(
      @CurrentUser() user: AuthUser,
      @Param('id', UUID_V4) id: string,
      @Body() _dto: EmptyBodyDto,
      @UploadedFile() file: UploadedFileData | undefined,
    ): Promise<RecordFile> {
      return this.attachments.upload(user, entity, id, file);
    }

    // The one route that answers with a file, not the JSON envelope.
    @Get(':fileId/file')
    @RequirePermission(module, 'view')
    async file(
      @CurrentUser() user: AuthUser,
      @Param('id', UUID_V4) id: string,
      @Param('fileId', UUID_V4) fileId: string,
      @Res({ passthrough: true }) response: Response,
    ): Promise<StreamableFile> {
      const download = await this.attachments.download(
        user,
        entity,
        id,
        fileId,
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

    @Patch(':fileId')
    @RequirePermission(module, 'edit')
    rename(
      @CurrentUser() user: AuthUser,
      @Param('id', UUID_V4) id: string,
      @Param('fileId', UUID_V4) fileId: string,
      @Body() dto: RenameFileDto,
    ): Promise<RecordFile> {
      return this.attachments.rename(user, entity, id, fileId, dto);
    }

    @Delete(':fileId')
    @HttpCode(200)
    @RequirePermission(module, 'delete')
    remove(
      @CurrentUser() user: AuthUser,
      @Param('id', UUID_V4) id: string,
      @Param('fileId', UUID_V4) fileId: string,
      @Body() dto: EmptyBodyDto,
    ): Promise<{ id: string }> {
      void dto;
      return this.attachments.remove(user, entity, id, fileId);
    }
  }

  // Four classes, four names: Nest and the logs tell them apart by name.
  Object.defineProperty(RecordAttachmentsController, 'name', {
    value: `${pathOf(entity)}AttachmentsController`,
  });
  return RecordAttachmentsController;
}

export const LeadAttachmentsController = attachmentsController('LEADS');
export const AccountAttachmentsController = attachmentsController('ACCOUNTS');
export const ContactAttachmentsController = attachmentsController('CONTACTS');
export const DealAttachmentsController = attachmentsController('DEALS');
