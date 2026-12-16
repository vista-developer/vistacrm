import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import {
  BCRYPT_ROUNDS,
  PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS,
  PASSWORD_RESET_TOKEN_TTL_MINUTES,
} from '../common/constants';
import { describeError } from '../common/errors/describe-error';
import { MailService } from '../mail/mail.service';
import { passwordResetEmail } from '../mail/templates/password-reset.template';
import { PrismaService } from '../prisma/prisma.service';
import { CLIENT_URL } from './auth.tokens';
import { INVALID_RESET_LINK } from './auth.types';
import type { ResetPasswordDto } from './dto/reset-password.dto';
import { TokenService } from './token.service';

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;

class ResetTokenConsumedError extends Error {}

/** Reset link with the token in the fragment, so no server or Referer sees it. */
export function buildResetUrl(clientUrl: string, rawToken: string): string {
  return `${clientUrl.replace(/\/+$/, '')}/reset-password#token=${rawToken}`;
}

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    @Inject(CLIENT_URL) private readonly clientUrl: string,
  ) {}

  /** Schedules the work and returns at once, so known and unknown emails take the same time. */
  requestReset(email: string): void {
    const job: Promise<void> = this.processRequest(email)
      .catch((error: unknown) => {
        this.logger.error(`[auth:forgotPassword] ${describeError(error)}`);
      })
      .finally(() => {
        this.inFlight.delete(job);
      });
    this.inFlight.add(job);
  }

  /** Resolves when every scheduled request has finished. */
  async whenIdle(): Promise<void> {
    while (this.inFlight.size > 0) {
      await Promise.all([...this.inFlight]);
    }
  }

  async resetPassword(dto: ResetPasswordDto): Promise<null> {
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: this.tokens.hashRefreshToken(dto.token) },
      select: {
        id: true,
        userId: true,
        companyId: true,
        usedAt: true,
        revokedAt: true,
        expiresAt: true,
        user: {
          select: { isActive: true, passwordHash: true, passwordSetAt: true },
        },
      },
    });
    const now = new Date();
    if (
      !record ||
      record.usedAt !== null ||
      record.revokedAt !== null ||
      record.expiresAt <= now ||
      !record.user.isActive
    ) {
      throw new BadRequestException(INVALID_RESET_LINK);
    }

    if (await bcrypt.compare(dto.newPassword, record.user.passwordHash)) {
      const message =
        'New password must be different from the current password';
      throw new BadRequestException({
        message,
        fieldErrors: { newPassword: [message] },
      });
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    try {
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.passwordResetToken.updateMany({
          where: {
            id: record.id,
            usedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
          data: { usedAt: now },
        });
        if (claimed.count === 0) throw new ResetTokenConsumedError();

        await tx.user.update({
          where: { id: record.userId },
          data: {
            passwordHash,
            ...(record.user.passwordSetAt === null
              ? { passwordSetAt: now }
              : {}),
          },
        });
        await tx.refreshSession.updateMany({
          where: { userId: record.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.passwordResetToken.updateMany({
          where: { userId: record.userId, usedAt: null, revokedAt: null },
          data: { revokedAt: now },
        });
        await this.audit.record(
          tx,
          { companyId: record.companyId, id: record.userId },
          [
            {
              action: 'user.password_reset_completed',
              entityId: record.userId,
            },
          ],
        );
      });
    } catch (error) {
      if (error instanceof ResetTokenConsumedError) {
        throw new BadRequestException(INVALID_RESET_LINK);
      }
      throw error;
    }
    return null;
  }

  private async processRequest(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        companyId: true,
        name: true,
        email: true,
        isActive: true,
      },
    });
    if (!user || !user.isActive) return;

    const now = Date.now();
    const { token, hash } = this.tokens.generateRefreshToken();
    const createdAt = new Date(now);
    const issued = await this.prisma.$transaction(async (tx) => {
      // Serialise concurrent requests per user so the cooldown check cannot race.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;
      const recent = await tx.passwordResetToken.findFirst({
        where: {
          userId: user.id,
          createdAt: {
            gt: new Date(
              now - PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS * MS_PER_SECOND,
            ),
          },
        },
        select: { id: true },
      });
      if (recent) return false;

      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null, revokedAt: null },
        data: { revokedAt: createdAt },
      });
      await tx.passwordResetToken.create({
        data: {
          companyId: user.companyId,
          userId: user.id,
          tokenHash: hash,
          createdAt,
          expiresAt: new Date(
            now + PASSWORD_RESET_TOKEN_TTL_MINUTES * MS_PER_MINUTE,
          ),
        },
        select: { id: true },
      });
      await this.audit.record(tx, { companyId: user.companyId, id: null }, [
        { action: 'user.password_reset_requested', entityId: user.id },
      ]);
      return true;
    });
    if (!issued) return;

    const resetUrl = buildResetUrl(this.clientUrl, token);
    if (!this.mail.isConfigured()) {
      this.logger.warn(
        `[auth:forgotPassword] SMTP not configured; reset link for ${user.email}: ${resetUrl}`,
      );
      return;
    }
    try {
      const content = passwordResetEmail({
        name: user.name,
        resetUrl,
        expiresInMinutes: PASSWORD_RESET_TOKEN_TTL_MINUTES,
      });
      await this.mail.send({ to: user.email, ...content });
    } catch {
      // MailService.send already logged a safe description of the failure.
    }
  }
}
