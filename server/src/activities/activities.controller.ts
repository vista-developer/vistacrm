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
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { ActivitiesService } from './activities.service';
import type { LeadNote, Paginated } from './activities.types';
import { ListNotesDto, NoteBodyDto } from './dto/note-fields.dto';

@Controller('leads/:leadId/notes')
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Get()
  @RequirePermission(PermissionModule.ACTIVITIES, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Param('leadId', new ParseUUIDPipe({ version: '4' })) leadId: string,
    @Query() query: ListNotesDto,
  ): Promise<Paginated<LeadNote>> {
    return this.activities.list(user, leadId, query);
  }

  @Post()
  @RequirePermission(PermissionModule.ACTIVITIES, 'create')
  add(
    @CurrentUser() user: AuthUser,
    @Param('leadId', new ParseUUIDPipe({ version: '4' })) leadId: string,
    @Body() dto: NoteBodyDto,
  ): Promise<LeadNote> {
    return this.activities.add(user, leadId, dto);
  }

  @Patch(':noteId')
  @RequirePermission(PermissionModule.ACTIVITIES, 'edit')
  edit(
    @CurrentUser() user: AuthUser,
    @Param('leadId', new ParseUUIDPipe({ version: '4' })) leadId: string,
    @Param('noteId', new ParseUUIDPipe({ version: '4' })) noteId: string,
    @Body() dto: NoteBodyDto,
  ): Promise<LeadNote> {
    return this.activities.edit(user, leadId, noteId, dto);
  }

  @Delete(':noteId')
  @HttpCode(200)
  @RequirePermission(PermissionModule.ACTIVITIES, 'edit')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('leadId', new ParseUUIDPipe({ version: '4' })) leadId: string,
    @Param('noteId', new ParseUUIDPipe({ version: '4' })) noteId: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<{ id: string }> {
    void dto;
    return this.activities.remove(user, leadId, noteId);
  }
}
