import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { FinishMetaConnectDto } from './dto/finish-meta-connect.dto';
import { ListMetaEventsDto } from './dto/list-meta-events.dto';
import { SetMetaFallbackOwnerDto } from './dto/set-meta-fallback-owner.dto';
import { UpdateMetaFormDto } from './dto/update-meta-form.dto';
import { UpdateMetaPageDto } from './dto/update-meta-page.dto';
import { MetaLeadsService } from './meta-leads.service';
import type {
  MetaEventItem,
  MetaFormItem,
  MetaIntegrationState,
  MetaPageItem,
  Paginated,
} from './meta-leads.types';

const INTEGRATIONS = PermissionModule.INTEGRATIONS;
const UUID = new ParseUUIDPipe({ version: '4' });

/** Settings → Integrations → Meta lead ads (plan 28, 4.2). Routing and validation only. */
@Controller('integrations/meta')
export class MetaLeadsController {
  constructor(private readonly meta: MetaLeadsService) {}

  @Get()
  @RequirePermission(INTEGRATIONS, 'view')
  state(@CurrentUser() user: AuthUser): Promise<MetaIntegrationState> {
    return this.meta.state(user);
  }

  @Post('connect/start')
  @HttpCode(200)
  @RequirePermission(INTEGRATIONS, 'configure')
  connectStart(
    @Body() _dto: EmptyBodyDto,
    @CurrentUser() user: AuthUser,
  ): Promise<{ dialogUrl: string }> {
    return this.meta.connectStart(user);
  }

  @Post('connect/finish')
  @HttpCode(200)
  @RequirePermission(INTEGRATIONS, 'configure')
  connectFinish(
    @CurrentUser() user: AuthUser,
    @Body() dto: FinishMetaConnectDto,
  ): Promise<MetaIntegrationState> {
    return this.meta.connectFinish(user, dto);
  }

  @Post('disconnect')
  @HttpCode(200)
  @RequirePermission(INTEGRATIONS, 'configure')
  disconnect(
    @Body() _dto: EmptyBodyDto,
    @CurrentUser() user: AuthUser,
  ): Promise<MetaIntegrationState> {
    return this.meta.disconnect(user);
  }

  @Patch('fallback-owner')
  @RequirePermission(INTEGRATIONS, 'configure')
  setFallbackOwner(
    @CurrentUser() user: AuthUser,
    @Body() dto: SetMetaFallbackOwnerDto,
  ): Promise<MetaIntegrationState> {
    return this.meta.setFallbackOwner(user, dto.ownerId.toLowerCase());
  }

  @Patch('pages/:id')
  @RequirePermission(INTEGRATIONS, 'configure')
  updatePage(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateMetaPageDto,
  ): Promise<MetaPageItem> {
    return this.meta.updatePage(user, id, dto.selected);
  }

  @Post('pages/:id/forms/refresh')
  @HttpCode(200)
  @RequirePermission(INTEGRATIONS, 'configure')
  refreshForms(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', UUID) id: string,
  ): Promise<MetaPageItem> {
    return this.meta.refreshForms(user, id);
  }

  @Put('forms/:id')
  @RequirePermission(INTEGRATIONS, 'configure')
  updateForm(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateMetaFormDto,
  ): Promise<MetaFormItem> {
    return this.meta.updateForm(user, id, dto);
  }

  @Get('events')
  @RequirePermission(INTEGRATIONS, 'view')
  events(
    @CurrentUser() user: AuthUser,
    @Query() query: ListMetaEventsDto,
  ): Promise<Paginated<MetaEventItem>> {
    return this.meta.listEvents(user, query);
  }

  @Post('events/:id/retry')
  @HttpCode(200)
  @RequirePermission(INTEGRATIONS, 'configure')
  retryEvent(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', UUID) id: string,
  ): Promise<MetaEventItem> {
    return this.meta.retryEvent(user, id);
  }
}
