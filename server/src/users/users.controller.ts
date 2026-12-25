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
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Delete,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { AdminPasswordThrottlerGuard } from '../common/guards/admin-password-throttler.guard';
import { PermissionModule } from '../generated/prisma/client';
import {
  AVATAR_UPLOAD_OPTIONS,
  AvatarTooLargeInterceptor,
} from './avatar-upload';
import type { UploadedAvatarFile } from './users-avatar.types';
import { AssigneeOptionsDto } from './dto/assignee-options.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersDto } from './dto/list-users.dto';
import { SetUserPasswordDto } from './dto/set-user-password.dto';
import { UpdateUserAssignmentDto } from './dto/update-user-assignment.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { OwnerOptionsDto } from './dto/owner-options.dto';
import { UserOptionsDto } from './dto/user-options.dto';
import { UsersService } from './users.service';
import type {
  AssigneeOption,
  OwnerOption,
  Paginated,
  PasswordResetLinkResult,
  RoleOption,
  UserDetail,
  UserOption,
  UserSummary,
} from './users.types';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermission(PermissionModule.USERS, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListUsersDto,
  ): Promise<Paginated<UserSummary>> {
    return this.users.list(user, query);
  }

  @Get('options')
  @RequirePermission(PermissionModule.USERS, 'view')
  options(
    @CurrentUser() user: AuthUser,
    @Query() query: UserOptionsDto,
  ): Promise<Paginated<UserOption>> {
    return this.users.options(user, query);
  }

  @Get('assignee-options')
  @AuthenticatedOnly()
  assigneeOptions(
    @CurrentUser() user: AuthUser,
    @Query() query: AssigneeOptionsDto,
  ): Promise<Paginated<AssigneeOption>> {
    return this.users.assigneeOptions(user, query);
  }

  @Get('owner-options')
  @AuthenticatedOnly()
  ownerOptions(
    @CurrentUser() user: AuthUser,
    @Query() query: OwnerOptionsDto,
  ): Promise<Paginated<OwnerOption>> {
    return this.users.ownerOptions(user, query);
  }

  @Get('role-options')
  @RequirePermission(PermissionModule.USERS, 'view')
  roleOptions(@CurrentUser() user: AuthUser): Promise<Paginated<RoleOption>> {
    return this.users.roleOptions(user);
  }

  @Get(':id')
  @RequirePermission(PermissionModule.USERS, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<UserDetail> {
    return this.users.get(user, id);
  }

  @Post()
  @RequirePermission(PermissionModule.USERS, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateUserDto,
  ): Promise<{ user: UserDetail; inviteEmailSent: boolean }> {
    return this.users.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission(PermissionModule.USERS, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserDetail> {
    return this.users.update(user, id, dto);
  }

  @Post(':id/avatar')
  @HttpCode(200)
  @RequirePermission(PermissionModule.USERS, 'edit')
  @UseInterceptors(
    AvatarTooLargeInterceptor,
    FileInterceptor('file', AVATAR_UPLOAD_OPTIONS),
  )
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() _dto: EmptyBodyDto,
    @UploadedFile() file: UploadedAvatarFile | undefined,
  ): Promise<UserDetail> {
    return this.users.uploadAvatar(user, id, file);
  }

  @Delete(':id/avatar')
  @HttpCode(200)
  @RequirePermission(PermissionModule.USERS, 'edit')
  removeAvatar(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<UserDetail> {
    void dto;
    return this.users.removeAvatar(user, id);
  }

  @Patch(':id/assignment')
  @RequirePermission(PermissionModule.USERS, 'edit')
  updateAssignment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserAssignmentDto,
  ): Promise<UserDetail> {
    return this.users.updateAssignment(user, id, dto);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermission(PermissionModule.USERS, 'edit')
  deactivate(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<UserDetail> {
    return this.users.deactivate(user, id);
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  @RequirePermission(PermissionModule.USERS, 'edit')
  reactivate(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<UserDetail> {
    return this.users.reactivate(user, id);
  }

  @Post(':id/invite')
  @HttpCode(200)
  @RequirePermission(PermissionModule.USERS, 'edit')
  resendInvite(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ inviteEmailSent: boolean }> {
    return this.users.resendInvite(user, id);
  }

  /** Plan 28e, 4.1: emails the person the standard 30-minute reset link. */
  @Post(':id/password-reset-link')
  @HttpCode(200)
  @RequirePermission(PermissionModule.USERS, 'configure')
  @UseGuards(AdminPasswordThrottlerGuard)
  sendPasswordResetLink(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PasswordResetLinkResult> {
    return this.users.sendPasswordResetLink(user, id);
  }

  /** Plan 28e, 4.2: an admin sets the person's password; they are signed out everywhere. */
  @Post(':id/password')
  @HttpCode(200)
  @RequirePermission(PermissionModule.USERS, 'configure')
  @UseGuards(AdminPasswordThrottlerGuard)
  setPassword(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetUserPasswordDto,
  ): Promise<UserDetail> {
    return this.users.setPassword(user, id, dto);
  }
}
