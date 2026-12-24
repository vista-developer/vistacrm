import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ExportCount } from '../common/export/export-columns';
import { sendExportFile } from '../common/export/export-response';
import { ExportContactsDto } from './dto/export-contacts.dto';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import type {
  ContactDetail,
  ContactDuplicates,
  ContactSummary,
  Paginated,
} from './contacts.types';
import { ContactsService } from './contacts.service';
import { CheckContactDuplicatesDto } from './dto/check-contact-duplicates.dto';
import { CreateContactDto, UpdateContactDto } from './dto/contact-fields.dto';
import { ListContactsDto } from './dto/list-contacts.dto';

@Controller('contacts')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get()
  @RequirePermission(PermissionModule.CONTACTS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListContactsDto,
  ): Promise<Paginated<ContactSummary>> {
    return this.contacts.list(user, query);
  }

  // Declared before ':id' so "export" is never read as an id.
  @Get('export/count')
  @RequirePermission(PermissionModule.CONTACTS, 'export')
  exportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportContactsDto,
  ): Promise<ExportCount> {
    return this.contacts.exportCount(user, query);
  }

  @Get('export')
  @RequirePermission(PermissionModule.CONTACTS, 'export')
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportContactsDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.contacts.exportFile(user, query),
      response,
    );
  }

  @Get('duplicates')
  @RequirePermission(PermissionModule.CONTACTS, 'view')
  duplicates(
    @CurrentUser() user: AuthUser,
    @Query() query: CheckContactDuplicatesDto,
  ): Promise<ContactDuplicates> {
    return this.contacts.duplicates(user, query);
  }

  @Get(':id')
  @RequirePermission(PermissionModule.CONTACTS, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ContactDetail> {
    return this.contacts.get(user, id);
  }

  @Post()
  @RequirePermission(PermissionModule.CONTACTS, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateContactDto,
  ): Promise<ContactDetail> {
    return this.contacts.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission(PermissionModule.CONTACTS, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateContactDto,
  ): Promise<ContactDetail> {
    return this.contacts.update(user, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission(PermissionModule.CONTACTS, 'delete')
  archive(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ContactDetail> {
    return this.contacts.archive(user, id);
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @RequirePermission(PermissionModule.CONTACTS, 'delete')
  unarchive(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ContactDetail> {
    return this.contacts.unarchive(user, id);
  }
}
