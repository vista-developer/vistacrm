import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/types/auth-user';
import {
  AVATAR_UPLOAD_OPTIONS,
  AvatarTooLargeInterceptor,
} from './avatar-upload';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import { ProfileService } from './profile.service';
import type { UploadedAvatarFile } from './users-avatar.types';
import type { MyProfile } from './users.types';

/** Routing and validation only; the service owns the rules (plan 28d, 4.2). */
@Controller('profile')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  @AuthenticatedOnly()
  get(@CurrentUser() user: AuthUser): Promise<MyProfile> {
    return this.profile.get(user);
  }

  @Patch()
  @AuthenticatedOnly()
  update(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateMyProfileDto,
  ): Promise<MyProfile> {
    return this.profile.update(user, dto);
  }

  @Post('avatar')
  @HttpCode(200)
  @AuthenticatedOnly()
  @UseInterceptors(
    AvatarTooLargeInterceptor,
    FileInterceptor('file', AVATAR_UPLOAD_OPTIONS),
  )
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @Body() dto: EmptyBodyDto,
    @UploadedFile() file: UploadedAvatarFile | undefined,
  ): Promise<MyProfile> {
    void dto;
    return this.profile.uploadAvatar(user, file);
  }

  @Delete('avatar')
  @HttpCode(200)
  @AuthenticatedOnly()
  removeAvatar(
    @CurrentUser() user: AuthUser,
    @Body() dto: EmptyBodyDto,
  ): Promise<MyProfile> {
    void dto;
    return this.profile.removeAvatar(user);
  }
}
