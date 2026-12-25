import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  BCRYPT_ROUNDS,
  REFRESH_REUSE_GRACE_SECONDS,
  REFRESH_TOKEN_TTL_DAYS,
} from '../common/constants';
import {
  AUTH_USER_SELECT,
  buildAccess,
} from '../common/authorization/load-access';
import type { AuthUser } from '../common/types/auth-user';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { IssuedTokens, LoginResult, MeResponse } from './auth.types';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { LoginDto } from './dto/login.dto';
import { AccessTokenPayload, TokenService } from './token.service';

const INVALID_LOGIN = 'Invalid email or password';
const SESSION_EXPIRED = 'Session expired';
const MS_PER_DAY = 86_400_000;

class ConcurrentRefreshError extends Error {}

/**
 * 401 for a refresh that lost a race or reused a token inside the grace window.
 * The controller must not clear cookies for it: another tab holds fresh ones.
 */
export class RefreshRaceException extends UnauthorizedException {}

export function toMeResponse(
  user: AuthUser,
  avatar: { id: string } | null,
): MeResponse {
  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      teamId: user.teamId,
      reportingManagerId: user.reportingManagerId,
      avatar,
    },
    company: user.company,
    role: user.companyRole,
    isSuperAdmin: user.isSuperAdmin,
    permissions: user.permissions,
  };
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  /** Compared when the email is unknown, to even out timing. */
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await bcrypt.hash('not-a-real-password', BCRYPT_ROUNDS);
  }

  async login(dto: LoginDto): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, companyId: true, passwordHash: true, isActive: true },
    });

    const passwordOk = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? this.dummyHash,
    );
    if (!user || !passwordOk || !user.isActive) {
      throw new UnauthorizedException(INVALID_LOGIN);
    }

    const issued = await this.createSession(
      this.prisma,
      user.id,
      user.companyId,
    );
    const authUser = await this.loadAuthUser({
      sub: user.id,
      sid: issued.sessionId,
      cid: user.companyId,
    });
    return { ...issued.tokens, me: await this.meFor(authUser) };
  }

  /** The signed-in person's `/auth/me` answer, with the picture id (one indexed read). */
  async meFor(user: AuthUser): Promise<MeResponse> {
    const avatar = await this.prisma.userAvatar.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    return toMeResponse(user, avatar);
  }

  async refresh(rawToken: string | undefined): Promise<IssuedTokens> {
    if (!rawToken) throw new UnauthorizedException(SESSION_EXPIRED);

    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash: this.tokens.hashRefreshToken(rawToken) },
      select: {
        id: true,
        userId: true,
        companyId: true,
        expiresAt: true,
        revokedAt: true,
        replacedById: true,
        user: { select: { isActive: true } },
      },
    });
    if (!session) throw new UnauthorizedException(SESSION_EXPIRED);

    const now = new Date();

    if (session.revokedAt) {
      const sinceRevoked = now.getTime() - session.revokedAt.getTime();
      if (
        session.replacedById &&
        sinceRevoked > REFRESH_REUSE_GRACE_SECONDS * 1000
      ) {
        await this.prisma.refreshSession.updateMany({
          where: { userId: session.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        this.logger.warn(
          `[auth:refresh] refresh token reuse detected for user ${session.userId}`,
        );
        throw new UnauthorizedException(SESSION_EXPIRED);
      }
      if (session.replacedById) throw new RefreshRaceException(SESSION_EXPIRED);
      throw new UnauthorizedException(SESSION_EXPIRED);
    }

    if (session.expiresAt <= now || !session.user.isActive) {
      await this.prisma.refreshSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now },
      });
      throw new UnauthorizedException(SESSION_EXPIRED);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await this.createSession(
          tx,
          session.userId,
          session.companyId,
        );
        const rotated = await tx.refreshSession.updateMany({
          where: { id: session.id, revokedAt: null },
          data: { revokedAt: now, replacedById: created.sessionId },
        });
        if (rotated.count === 0) throw new ConcurrentRefreshError();
        return created.tokens;
      });
    } catch (error) {
      if (error instanceof ConcurrentRefreshError) {
        throw new RefreshRaceException(SESSION_EXPIRED);
      }
      throw error;
    }
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await this.prisma.refreshSession.updateMany({
      where: {
        tokenHash: this.tokens.hashRefreshToken(rawToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async changePassword(
    user: AuthUser,
    dto: ChangePasswordDto,
  ): Promise<IssuedTokens> {
    const record = await this.prisma.user.findFirst({
      where: { id: user.id, companyId: user.companyId },
      select: { passwordHash: true },
    });
    if (!record) throw new UnauthorizedException();

    if (!(await bcrypt.compare(dto.currentPassword, record.passwordHash))) {
      throw new BadRequestException({
        message: 'Current password is incorrect',
        fieldErrors: { currentPassword: ['Current password is incorrect'] },
      });
    }
    if (await bcrypt.compare(dto.newPassword, record.passwordHash)) {
      const message =
        'New password must be different from the current password';
      throw new BadRequestException({
        message,
        fieldErrors: { newPassword: [message] },
      });
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });
      await tx.refreshSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      const created = await this.createSession(tx, user.id, user.companyId);
      return created.tokens;
    });
  }

  /** bcrypt hash of a new password (plan 28e, 5.3). Run outside any row lock. */
  hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  /**
   * An admin sets someone's password (plan 28e, 5.3): writes the hash (and
   * `passwordSetAt` when `markSet`), then ends every refresh session and voids
   * every reset and invite link. Runs inside the caller's transaction, which
   * holds the user row lock and has checked company, scope and manageability.
   */
  async replacePassword(
    tx: Pick<
      Prisma.TransactionClient,
      'user' | 'refreshSession' | 'passwordResetToken'
    >,
    input: {
      userId: string;
      passwordHash: string;
      now: Date;
      markSet: boolean;
    },
  ): Promise<void> {
    await tx.user.update({
      where: { id: input.userId },
      data: {
        passwordHash: input.passwordHash,
        ...(input.markSet ? { passwordSetAt: input.now } : {}),
      },
      select: { id: true },
    });
    await this.revokeUserCredentials(tx, input.userId, input.now, {
      sessions: true,
    });
  }

  /**
   * Revokes a user's outstanding reset/invite links and, when asked, all
   * refresh sessions. Runs inside the caller's transaction. Callers pass a
   * userId they have already loaded with a company filter.
   */
  async revokeUserCredentials(
    tx: Pick<Prisma.TransactionClient, 'refreshSession' | 'passwordResetToken'>,
    userId: string,
    now: Date,
    options: { sessions: boolean },
  ): Promise<void> {
    if (options.sessions) {
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
    }
    await tx.passwordResetToken.updateMany({
      where: { userId, usedAt: null, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  async loadAuthUser(payload: AccessTokenPayload): Promise<AuthUser> {
    const session = await this.prisma.refreshSession.findUnique({
      where: { id: payload.sid },
      select: {
        id: true,
        userId: true,
        revokedAt: true,
        expiresAt: true,
        user: { select: AUTH_USER_SELECT },
      },
    });
    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date() ||
      session.userId !== payload.sub
    ) {
      throw new UnauthorizedException();
    }
    const user = session.user;
    if (
      !user.isActive ||
      user.companyId !== payload.cid ||
      user.companyRole.companyId !== user.companyId
    ) {
      throw new UnauthorizedException();
    }

    return {
      id: user.id,
      companyId: user.companyId,
      email: user.email,
      name: user.name,
      teamId: user.teamId,
      reportingManagerId: user.reportingManagerId,
      sessionId: session.id,
      company: user.company,
      ...buildAccess(user),
    };
  }

  /**
   * Live sockets (plan 28c, 5.1): verifies HS256 and `exp`, then the same
   * session, user and company checks as every HTTP request. Throws
   * UnauthorizedException; the message never carries the token.
   */
  async authenticateAccessToken(token: string): Promise<{
    user: AuthUser;
    sessionId: string;
    expiresAt: Date;
  }> {
    const payload = this.tokens.verifyAccessToken(token);
    if (payload === null) throw new UnauthorizedException();
    const user = await this.loadAuthUser(payload);
    return {
      user,
      sessionId: payload.sid,
      expiresAt: new Date(payload.exp * 1000),
    };
  }

  /**
   * One query for a batch of sessions (plan 28c, 5.1). A session is live when
   * it is not revoked or expired, its user is active and the role belongs to
   * the user's company. Sessions that are not live are absent from the map
   * except that a rotated one (a token refresh) is returned with
   * `rotated: true` and `live: false`, so the client is told to renew.
   */
  async liveSessions(
    sessionIds: string[],
  ): Promise<
    Map<
      string,
      { userId: string; companyId: string; live: boolean; rotated: boolean }
    >
  > {
    const result = new Map<
      string,
      { userId: string; companyId: string; live: boolean; rotated: boolean }
    >();
    if (sessionIds.length === 0) return result;
    const now = new Date();
    const rows = await this.prisma.refreshSession.findMany({
      where: { id: { in: sessionIds } },
      select: {
        id: true,
        userId: true,
        companyId: true,
        revokedAt: true,
        expiresAt: true,
        replacedById: true,
        user: {
          select: {
            isActive: true,
            companyId: true,
            companyRole: { select: { companyId: true } },
          },
        },
      },
    });
    for (const row of rows) {
      const live =
        row.revokedAt === null &&
        row.expiresAt > now &&
        row.user.isActive &&
        row.user.companyId === row.companyId &&
        row.user.companyRole.companyId === row.user.companyId;
      result.set(row.id, {
        userId: row.userId,
        companyId: row.companyId,
        live,
        rotated: !live && row.revokedAt !== null && row.replacedById !== null,
      });
    }
    return result;
  }

  /** Creates a session row and signs the matching tokens. `userId`/`companyId` come from the verified user or session. */
  private async createSession(
    db: Pick<Prisma.TransactionClient, 'refreshSession'>,
    userId: string,
    companyId: string,
  ): Promise<{ sessionId: string; tokens: IssuedTokens }> {
    const { token, hash } = this.tokens.generateRefreshToken();
    const session = await db.refreshSession.create({
      data: {
        companyId,
        userId,
        tokenHash: hash,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * MS_PER_DAY),
      },
      select: { id: true },
    });
    const signed = this.tokens.signAccessToken({
      sub: userId,
      sid: session.id,
      cid: companyId,
    });
    return {
      sessionId: session.id,
      tokens: { ...signed, refreshToken: token },
    };
  }
}
