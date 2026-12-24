import {
  Body,
  Controller,
  Get,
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
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { sendExportFile } from '../common/export/export-response';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { IMPORT_UPLOAD_OPTIONS } from '../common/upload-options';
import { ImportEntity, PermissionModule } from '../generated/prisma/client';
import {
  CancelImportDto,
  CreateImportDto,
  StartImportDto,
} from './dto/create-import.dto';
import { ImportTemplateDto } from './dto/import-template.dto';
import { ListImportsDto } from './dto/list-imports.dto';
import { ImportTooLargeInterceptor } from './import-too-large.interceptor';
import { ImportsService, type UploadedImport } from './imports.service';
import type { ImportJobListItem, ImportJobView } from './imports.types';

const UUID = new ParseUUIDPipe({ version: '4' });

/**
 * Routing only (plan 27, 4 Part C). Starting a check needs the record
 * module's Import right (here) and Create right (in the service). Static
 * paths are declared before `:id`.
 */
@Controller('imports')
@UseInterceptors(ImportTooLargeInterceptor)
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  // --- templates ---------------------------------------------------------------

  @Get('leads/template')
  @RequirePermission(PermissionModule.LEADS, 'import')
  leadsTemplate(
    @Query() query: ImportTemplateDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return this.template(ImportEntity.LEADS, query, response);
  }

  @Get('accounts/template')
  @RequirePermission(PermissionModule.ACCOUNTS, 'import')
  accountsTemplate(
    @Query() query: ImportTemplateDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return this.template(ImportEntity.ACCOUNTS, query, response);
  }

  @Get('contacts/template')
  @RequirePermission(PermissionModule.CONTACTS, 'import')
  contactsTemplate(
    @Query() query: ImportTemplateDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return this.template(ImportEntity.CONTACTS, query, response);
  }

  // --- the check ---------------------------------------------------------------

  @Post('leads')
  @RequirePermission(PermissionModule.LEADS, 'import')
  @UseInterceptors(FileInterceptor('file', IMPORT_UPLOAD_OPTIONS))
  checkLeads(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateImportDto,
    @UploadedFile() file: UploadedImport | undefined,
  ): Promise<ImportJobView> {
    return this.imports.preview(user, ImportEntity.LEADS, dto, file);
  }

  @Post('accounts')
  @RequirePermission(PermissionModule.ACCOUNTS, 'import')
  @UseInterceptors(FileInterceptor('file', IMPORT_UPLOAD_OPTIONS))
  checkAccounts(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateImportDto,
    @UploadedFile() file: UploadedImport | undefined,
  ): Promise<ImportJobView> {
    return this.imports.preview(user, ImportEntity.ACCOUNTS, dto, file);
  }

  @Post('contacts')
  @RequirePermission(PermissionModule.CONTACTS, 'import')
  @UseInterceptors(FileInterceptor('file', IMPORT_UPLOAD_OPTIONS))
  checkContacts(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateImportDto,
    @UploadedFile() file: UploadedImport | undefined,
  ): Promise<ImportJobView> {
    return this.imports.preview(user, ImportEntity.CONTACTS, dto, file);
  }

  // --- jobs --------------------------------------------------------------------

  @Get()
  @AuthenticatedOnly()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListImportsDto,
  ): Promise<Paginated<ImportJobListItem>> {
    return this.imports.list(user, query);
  }

  @Get(':id')
  @AuthenticatedOnly()
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<ImportJobView> {
    return this.imports.get(user, id);
  }

  @Post(':id/start')
  @AuthenticatedOnly()
  start(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: StartImportDto,
  ): Promise<ImportJobView> {
    void dto;
    return this.imports.start(user, id);
  }

  @Post(':id/cancel')
  @AuthenticatedOnly()
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: CancelImportDto,
  ): Promise<ImportJobView> {
    void dto;
    return this.imports.cancel(user, id);
  }

  private async template(
    entity: ImportEntity,
    query: ImportTemplateDto,
    response: Response,
  ): Promise<StreamableFile> {
    const file = await this.imports.template(entity, query.format);
    return sendExportFile(file, response);
  }
}
