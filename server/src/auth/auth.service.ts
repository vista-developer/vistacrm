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
import { buildPermissionMatrix } from '../common/authorization/permission-matrix';
import { isSuperAdmin } from '../common/authorization/is-super-admin';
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

const AUTH_USER_SELECT = {
  id: true,
  companyId: true,
  email: true,
  name: true,
  teamId: true,
  reportingManagerId: true,
  isActive: true,
  company: { select: { id: true, name: true, timezone: true } },
  companyRole: {
    select: {
      id: true,
      companyId: true,
      code: true,
      name: true,
      systemRole: true,
      permissions: {
        select: {
          module: true,
          scope: true,
          canView: true,
          canCreate: true,
          canEdit: true,
          canDelete: true,
          canImport: true,
          canExport: true,
          canAssign: true,
          canSend: true,
          canConfigure: true,
        },
      },
    },
  },
  managedTeams: {
    select: {
      id: true,
      members: { select: { id: true, companyId: true } },
    },
  },
  directReports: { select: { id: true, companyId: true } },
} satisfies Prisma.UserSelect;

export function toMeResponse(user: AuthUser): MeResponse {
  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      teamId: user.teamId,
      reportingManagerId: user.reportingManagerId,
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
    return { ...issued.tokens, me: toMeResponse(authUser) };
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
      companyRole: {
        id: user.companyRole.id,
        code: user.companyRole.code,
        name: user.companyRole.name,
        systemRole: user.companyRole.systemRole,
      },
      isSuperAdmin: isSuperAdmin({ companyRole: user.companyRole }),
      permissions: buildPermissionMatrix(
        user.companyRole,
        user.companyRole.permissions,
      ),
      managedTeamIds: user.managedTeams.map((team) => team.id),
      teamScopeUserIds: [
        ...new Set([
          user.id,
          ...[
            ...user.managedTeams.flatMap((team) => team.members),
            ...user.directReports,
          ]
            .filter((member) => member.companyId === user.companyId)
            .map((member) => member.id),
        ]),
      ],
    };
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
