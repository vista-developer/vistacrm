import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { EmptyBodyDto } from '../../auth/dto/empty-body.dto';
import { AuthenticatedOnly } from '../../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PushTestThrottlerGuard } from '../../common/guards/push-test-throttler.guard';
import type { AuthUser } from '../../common/types/auth-user';
import { SavePushDeviceDto } from '../dto/save-push-device.dto';
import type {
  PushConfig,
  PushDevice,
  PushTestResult,
} from '../notifications.types';
import { PushDevicesService } from './push-devices.service';
import { PushService } from './push.service';

/** Plan 28c, 4.2. Every route is the caller's own; there is no permission row. */
@Controller('notifications/push')
@AuthenticatedOnly()
export class PushController {
  constructor(
    private readonly devices: PushDevicesService,
    private readonly push: PushService,
  ) {}

  @Get('config')
  config(): PushConfig {
    return this.devices.pushConfig();
  }

  @Get('devices')
  list(
    @CurrentUser() user: AuthUser,
  ): Promise<{ items: PushDevice[]; total: number; page: 1; limit: 10 }> {
    return this.devices.list(user);
  }

  /** 201 when a device was added, 200 when the browser was already known. */
  @Post('devices')
  async save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SavePushDeviceDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PushDevice> {
    const { device, created } = await this.devices.save(user, dto);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return device;
  }

  @Delete('devices/:id')
  remove(
    @Body() _dto: EmptyBodyDto,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ id: string }> {
    return this.devices.remove(user, id);
  }

  @Post('test')
  @HttpCode(200)
  @UseGuards(PushTestThrottlerGuard)
  test(
    @Body() _dto: EmptyBodyDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PushTestResult> {
    return this.push.test(user);
  }
}
