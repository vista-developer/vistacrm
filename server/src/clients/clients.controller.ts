import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ExportCount } from '../common/export/export-columns';
import { sendExportFile } from '../common/export/export-response';
import { ExportClientsDto } from './dto/export-clients.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import type { EngagementDetail } from '../billing/engagements.types';
import { PermissionModule } from '../generated/prisma/client';
import { ListClientsDto } from './dto/list-clients.dto';
import { ClientsService } from './clients.service';
import type { ClientDetail, ClientListItem } from './clients.types';

const UUID = new ParseUUIDPipe({ version: '4' });

/** Routing and validation only. `:id` is the company (Account) id. */
@Controller('clients')
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get()
  @RequirePermission(PermissionModule.ACCOUNTS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListClientsDto,
  ): Promise<Paginated<ClientListItem>> {
    return this.clients.list(user, query);
  }

  // Declared before ':id' so "export" is never read as an id.
  @Get('export/count')
  @RequirePermission(PermissionModule.ACCOUNTS, 'export')
  exportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportClientsDto,
  ): Promise<ExportCount> {
    return this.clients.exportCount(user, query);
  }

  @Get('export')
  @RequirePermission(PermissionModule.ACCOUNTS, 'export')
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportClientsDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(await this.clients.exportFile(user, query), response);
  }

  @Get(':id')
  @RequirePermission(PermissionModule.ACCOUNTS, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<ClientDetail> {
    return this.clients.get(user, id);
  }

  @Get(':id/engagements')
  @RequirePermission(PermissionModule.BILLING, 'view')
  engagements(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<EngagementDetail[]> {
    return this.clients.engagements(user, id);
  }
}
