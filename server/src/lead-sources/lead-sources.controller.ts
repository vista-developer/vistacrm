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
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { PermissionModule } from '../generated/prisma/client';
import {
  CreateLeadSourceDto,
  OrderLeadSourcesDto,
  UpdateLeadSourceDto,
} from './dto/lead-source-fields.dto';
import { LeadSourceOptionsDto } from './dto/lead-source-options.dto';
import { LeadSourcesService } from './lead-sources.service';
import type { LeadSource, LeadSourceOption } from './lead-sources.types';

@Controller('lead-sources')
export class LeadSourcesController {
  constructor(private readonly sources: LeadSourcesService) {}

  // Declared before any ':id' route so "options" is never read as an id.
  @Get('options')
  @RequirePermission(PermissionModule.LEADS, 'view')
  options(
    @CurrentUser() user: AuthUser,
    @Query() query: LeadSourceOptionsDto,
  ): Promise<Paginated<LeadSourceOption>> {
    return this.sources.options(user, query);
  }

  @Get()
  @RequirePermission(PermissionModule.LEADS, 'configure')
  list(@CurrentUser() user: AuthUser): Promise<Paginated<LeadSource>> {
    return this.sources.list(user);
  }

  @Post()
  @RequirePermission(PermissionModule.LEADS, 'configure')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateLeadSourceDto,
  ): Promise<LeadSource> {
    return this.sources.create(user, dto);
  }

  // Declared before ':id' so "order" is never read as an id.
  @Put('order')
  @HttpCode(200)
  @RequirePermission(PermissionModule.LEADS, 'configure')
  order(
    @CurrentUser() user: AuthUser,
    @Body() dto: OrderLeadSourcesDto,
  ): Promise<Paginated<LeadSource>> {
    return this.sources.order(user, dto);
  }

  @Patch(':id')
  @RequirePermission(PermissionModule.LEADS, 'configure')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeadSourceDto,
  ): Promise<LeadSource> {
    return this.sources.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  @RequirePermission(PermissionModule.LEADS, 'configure')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ id: string }> {
    return this.sources.remove(user, id);
  }
}
