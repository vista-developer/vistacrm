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
import { ExportAccountsDto } from './dto/export-accounts.dto';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import type {
  AccountDetail,
  AccountDuplicates,
  AccountOption,
  AccountSummary,
  Paginated,
} from './accounts.types';
import { AccountsService } from './accounts.service';
import { AccountOptionsDto } from './dto/account-options.dto';
import { CreateAccountDto, UpdateAccountDto } from './dto/account-fields.dto';
import { CheckAccountDuplicatesDto } from './dto/check-account-duplicates.dto';
import { ListAccountsDto } from './dto/list-accounts.dto';

@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  @RequirePermission(PermissionModule.ACCOUNTS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListAccountsDto,
  ): Promise<Paginated<AccountSummary>> {
    return this.accounts.list(user, query);
  }

  // Declared before ':id' so "export" is never read as an id.
  @Get('export/count')
  @RequirePermission(PermissionModule.ACCOUNTS, 'export')
  exportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportAccountsDto,
  ): Promise<ExportCount> {
    return this.accounts.exportCount(user, query);
  }

  @Get('export')
  @RequirePermission(PermissionModule.ACCOUNTS, 'export')
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportAccountsDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.accounts.exportFile(user, query),
      response,
    );
  }

  @Get('duplicates')
  @RequirePermission(PermissionModule.ACCOUNTS, 'view')
  duplicates(
    @CurrentUser() user: AuthUser,
    @Query() query: CheckAccountDuplicatesDto,
  ): Promise<AccountDuplicates> {
    return this.accounts.duplicates(user, query);
  }

  @Get('options')
  @RequirePermission(PermissionModule.ACCOUNTS, 'view')
  options(
    @CurrentUser() user: AuthUser,
    @Query() query: AccountOptionsDto,
  ): Promise<Paginated<AccountOption>> {
    return this.accounts.options(user, query);
  }

  @Get(':id')
  @RequirePermission(PermissionModule.ACCOUNTS, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<AccountDetail> {
    return this.accounts.get(user, id);
  }

  @Post()
  @RequirePermission(PermissionModule.ACCOUNTS, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateAccountDto,
  ): Promise<AccountDetail> {
    return this.accounts.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission(PermissionModule.ACCOUNTS, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateAccountDto,
  ): Promise<AccountDetail> {
    return this.accounts.update(user, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission(PermissionModule.ACCOUNTS, 'delete')
  archive(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<AccountDetail> {
    return this.accounts.archive(user, id);
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @RequirePermission(PermissionModule.ACCOUNTS, 'delete')
  unarchive(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<AccountDetail> {
    return this.accounts.unarchive(user, id);
  }
}
