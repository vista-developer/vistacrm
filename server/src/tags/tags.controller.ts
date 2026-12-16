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
} from '@nestjs/common';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { PermissionModule } from '../generated/prisma/client';
import { ListTagsDto } from './dto/list-tags.dto';
import { TagOptionsDto } from './dto/tag-options.dto';
import { CreateTagDto, MergeTagDto, UpdateTagDto } from './dto/tag-fields.dto';
import { TagsService } from './tags.service';
import type { ManagedTag, TagOption } from './tags.types';

@Controller('tags')
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  // Declared before the ':id' routes so "options" is never read as an id.
  @Get('options')
  @AuthenticatedOnly()
  options(
    @CurrentUser() user: AuthUser,
    @Query() query: TagOptionsDto,
  ): Promise<Paginated<TagOption>> {
    return this.tags.options(user, query);
  }

  @Get()
  @RequirePermission(PermissionModule.LEADS, 'configure')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListTagsDto,
  ): Promise<Paginated<ManagedTag>> {
    return this.tags.list(user, query);
  }

  @Post()
  @RequirePermission(PermissionModule.LEADS, 'configure')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateTagDto,
  ): Promise<ManagedTag> {
    return this.tags.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission(PermissionModule.LEADS, 'configure')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTagDto,
  ): Promise<ManagedTag> {
    return this.tags.update(user, id, dto);
  }

  @Post(':id/merge')
  @HttpCode(200)
  @RequirePermission(PermissionModule.LEADS, 'configure')
  merge(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MergeTagDto,
  ): Promise<ManagedTag> {
    return this.tags.merge(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  @RequirePermission(PermissionModule.LEADS, 'configure')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ id: string }> {
    return this.tags.remove(user, id);
  }
}
