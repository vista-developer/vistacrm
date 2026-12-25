import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { normalizeIp, ThrottlerModule } from '@nestjs/throttler';
import {
  ADMIN_PASSWORD_LIMIT,
  ADMIN_PASSWORD_WINDOW_SECONDS,
  FORGOT_ACCOUNT_LIMIT,
  FORGOT_IP_LIMIT,
  FORGOT_WINDOW_SECONDS,
  LOGIN_ACCOUNT_LIMIT,
  LOGIN_IP_LIMIT,
  LOGIN_WINDOW_SECONDS,
  PASSWORD_CHANGE_LIMIT,
  PASSWORD_CHANGE_WINDOW_SECONDS,
  PUBLIC_ACCEPT_LIMIT,
  PUBLIC_ACCEPT_WINDOW_SECONDS,
  PUBLIC_CHECKOUT_LIMIT,
  PUBLIC_CHECKOUT_WINDOW_SECONDS,
  PUBLIC_READ_LIMIT,
  PUBLIC_READ_WINDOW_SECONDS,
  REFRESH_IP_LIMIT,
  RESET_IP_LIMIT,
  PUSH_TEST_THROTTLE,
  RESET_WINDOW_SECONDS,
} from '../common/constants';
import { validateEnv } from '../common/config/env';
import { CLIENT_URL } from './auth.tokens';
import { AuthThrottlerGuard } from '../common/guards/auth-throttler.guard';
import type { AuthUser } from '../common/types/auth-user';
import { AuditModule } from '../audit/audit.module';
import { MailModule } from '../mail/mail.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { InviteService } from './invite.service';
import { JwtStrategy } from './jwt.strategy';
import { PasswordResetService } from './password-reset.service';
import { TokenService } from './token.service';

const MS_PER_SECOND = 1000;

type TrackerRequest = {
  ip?: string;
  body?: unknown;
  user?: unknown;
};

function ipOf(req: TrackerRequest): string {
  return req.ip ? normalizeIp(req.ip) : '';
}

function accountTracker(req: TrackerRequest): string {
  const body = req.body as { email?: unknown } | undefined;
  const email =
    typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  return `${ipOf(req)}:${email}`;
}

function ipTracker(req: TrackerRequest): string {
  return ipOf(req);
}

function userTracker(req: TrackerRequest): string {
  return (req.user as AuthUser | undefined)?.id ?? ipOf(req);
}

@Module({
  imports: [
    PassportModule,
    MailModule,
    AuditModule,
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: process.env.JWT_ACCESS_SECRET as string,
        signOptions: { algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: 'loginAccount',
          limit: LOGIN_ACCOUNT_LIMIT,
          ttl: LOGIN_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: accountTracker,
        },
        {
          name: 'loginIp',
          limit: LOGIN_IP_LIMIT,
          ttl: LOGIN_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: ipTracker,
        },
        {
          name: 'refresh',
          limit: REFRESH_IP_LIMIT,
          ttl: LOGIN_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: ipTracker,
        },
        {
          name: 'passwordChange',
          limit: PASSWORD_CHANGE_LIMIT,
          ttl: PASSWORD_CHANGE_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: userTracker,
        },
        {
          name: 'forgotAccount',
          limit: FORGOT_ACCOUNT_LIMIT,
          ttl: FORGOT_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: accountTracker,
        },
        {
          name: 'forgotIp',
          limit: FORGOT_IP_LIMIT,
          ttl: FORGOT_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: ipTracker,
        },
        {
          name: 'resetIp',
          limit: RESET_IP_LIMIT,
          ttl: RESET_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: ipTracker,
        },
        // Admin password routes (plan 28e, 5.8). Only AdminPasswordThrottlerGuard
        // keeps it; AuthThrottlerGuard drops every adminPassword* name.
        {
          name: 'adminPassword',
          limit: ADMIN_PASSWORD_LIMIT,
          ttl: ADMIN_PASSWORD_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: userTracker,
        },
        // The test-push route (plan 28c, 4.2). Only PushTestThrottlerGuard keeps
        // it; AuthThrottlerGuard drops it.
        {
          name: 'pushTest',
          limit: PUSH_TEST_THROTTLE.limit,
          ttl: PUSH_TEST_THROTTLE.ttl,
          getTracker: userTracker,
        },
        // The public quotation page. AuthThrottlerGuard drops every public*
        // name and PublicThrottlerGuard keeps only these (plan 19b, 5.10).
        {
          name: 'publicRead',
          limit: PUBLIC_READ_LIMIT,
          ttl: PUBLIC_READ_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: ipTracker,
        },
        {
          name: 'publicAccept',
          limit: PUBLIC_ACCEPT_LIMIT,
          ttl: PUBLIC_ACCEPT_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: ipTracker,
        },
        {
          name: 'publicCheckout',
          limit: PUBLIC_CHECKOUT_LIMIT,
          ttl: PUBLIC_CHECKOUT_WINDOW_SECONDS * MS_PER_SECOND,
          getTracker: ipTracker,
        },
      ],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordResetService,
    InviteService,
    TokenService,
    JwtStrategy,
    AuthThrottlerGuard,
    {
      provide: CLIENT_URL,
      useFactory: () => validateEnv(process.env).clientUrl,
    },
  ],
  exports: [AuthService, InviteService],
})
export class AuthModule {}
