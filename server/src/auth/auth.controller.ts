import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { REFRESH_COOKIE_NAME } from '../common/constants';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { AuthThrottlerGuard } from '../common/guards/auth-throttler.guard';
import type { AuthUser } from '../common/types/auth-user';
import { clearAuthCookies, setAuthCookies } from './auth-cookies';
import {
  AuthService,
  RefreshRaceException,
  toMeResponse,
} from './auth.service';
import type { LoginResponse, MeResponse, RefreshResponse } from './auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { EmptyBodyDto } from './dto/empty-body.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { PasswordResetService } from './password-reset.service';

function readRefreshCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

@Controller('auth')
@UseGuards(AuthThrottlerGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @SkipThrottle({
    refresh: true,
    passwordChange: true,
    forgotAccount: true,
    forgotIp: true,
    resetIp: true,
  })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const { refreshToken, me, ...access } = await this.auth.login(dto);
    setAuthCookies(res, {
      accessToken: access.accessToken,
      refreshToken,
    });
    return { ...access, me };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @SkipThrottle({
    loginAccount: true,
    loginIp: true,
    passwordChange: true,
    forgotAccount: true,
    forgotIp: true,
    resetIp: true,
  })
  async refresh(
    @Body() _dto: EmptyBodyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RefreshResponse> {
    try {
      const { refreshToken, ...access } = await this.auth.refresh(
        readRefreshCookie(req),
      );
      setAuthCookies(res, { accessToken: access.accessToken, refreshToken });
      return access;
    } catch (error) {
      if (
        error instanceof UnauthorizedException &&
        !(error instanceof RefreshRaceException)
      ) {
        clearAuthCookies(res);
      }
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  @SkipThrottle({
    loginAccount: true,
    loginIp: true,
    refresh: true,
    passwordChange: true,
    forgotAccount: true,
    forgotIp: true,
    resetIp: true,
  })
  async logout(
    @Body() _dto: EmptyBodyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<null> {
    try {
      await this.auth.logout(readRefreshCookie(req));
    } finally {
      clearAuthCookies(res);
    }
    return null;
  }

  @AuthenticatedOnly()
  @Get('me')
  @SkipThrottle({
    loginAccount: true,
    loginIp: true,
    refresh: true,
    passwordChange: true,
    forgotAccount: true,
    forgotIp: true,
    resetIp: true,
  })
  me(@CurrentUser() user: AuthUser): MeResponse {
    return toMeResponse(user);
  }

  @AuthenticatedOnly()
  @Patch('password')
  @SkipThrottle({
    loginAccount: true,
    loginIp: true,
    refresh: true,
    forgotAccount: true,
    forgotIp: true,
    resetIp: true,
  })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RefreshResponse> {
    const { refreshToken, ...access } = await this.auth.changePassword(
      user,
      dto,
    );
    setAuthCookies(res, { accessToken: access.accessToken, refreshToken });
    return access;
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  @SkipThrottle({
    loginAccount: true,
    loginIp: true,
    refresh: true,
    passwordChange: true,
    resetIp: true,
  })
  forgotPassword(@Body() dto: ForgotPasswordDto): null {
    this.passwordReset.requestReset(dto.email);
    return null;
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @SkipThrottle({
    loginAccount: true,
    loginIp: true,
    refresh: true,
    passwordChange: true,
    forgotAccount: true,
    forgotIp: true,
  })
  resetPassword(@Body() dto: ResetPasswordDto): Promise<null> {
    return this.passwordReset.resetPassword(dto);
  }
}
