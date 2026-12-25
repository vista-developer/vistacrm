import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  INVITE_TOKEN_TTL_HOURS,
  PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS,
  PASSWORD_RESET_TOKEN_TTL_MINUTES,
} from '../common/constants';
import { describeMailError } from '../common/errors/describe-error';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { inviteEmail } from '../mail/templates/invite.template';
import { passwordResetEmail } from '../mail/templates/password-reset.template';
import { PrismaService } from '../prisma/prisma.service';
import { CLIENT_URL } from './auth.tokens';
import { buildResetUrl } from './password-reset.service';
import { TokenService } from './token.service';

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

export type InviteTarget = {
  id: string;
  companyId: string;
  name: string;
  email: string;
};

export type InviteResult = {
  emailSent: boolean;
  /** Set when the 02a cooldown blocked the invite; nothing was issued. */
  retryAfterSeconds?: number;
  /**
   * Set when the person was deactivated (or has no password) between the
   * caller's check and the locked re-check; nothing was issued.
   */
  unavailable?: boolean;
};

/** Invite link with the token in the fragment, so no server or Referer sees it. */
export function buildInviteUrl(clientUrl: string, rawToken: string): string {
  return `${clientUrl.replace(/\/+$/, '')}/set-password#token=${rawToken}`;
}

@Injectable()
export class InviteService {
  private readonly logger = new Logger(InviteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    @Inject(CLIENT_URL) private readonly clientUrl: string,
  ) {}

  /**
   * Issues a fresh 72 h set-password link (revoking earlier ones) and emails
   * it. A mail failure is logged and reported as `emailSent: false`.
   */
  async sendInvite(target: InviteTarget): Promise<InviteResult> {
    const { token, outcome } = await this.issueLink(
      target,
      INVITE_TOKEN_TTL_HOURS * MS_PER_HOUR,
    );
    if (!outcome.issued) {
      return {
        emailSent: false,
        retryAfterSeconds: Math.max(1, outcome.retryAfterSeconds),
      };
    }

    const inviteUrl = buildInviteUrl(this.clientUrl, token);
    if (!this.mail.isConfigured()) {
      this.logger.warn(
        `[auth:sendInvite] SMTP not configured; invite link for user ${target.id}: ${inviteUrl}`,
      );
      return { emailSent: false };
    }
    try {
      const content = inviteEmail({
        name: target.name,
        inviteUrl,
        expiresInHours: INVITE_TOKEN_TTL_HOURS,
      });
      await this.mail.send({ to: target.email, ...content });
      return { emailSent: true };
    } catch (error) {
      this.logger.error(`[auth:sendInvite] ${describeMailError(error)}`);
      return { emailSent: false };
    }
  }

  /**
   * Plan 28e, 5.2: an admin sends the standard 30-minute reset link. Same
   * token rules and cooldown as an invite. The audit row is written in the
   * token's transaction; the link is never logged. A mail failure is logged
   * and reported as `emailSent: false`.
   */
  async sendResetLink(
    target: InviteTarget,
    actor: { companyId: string; id: string; name: string },
  ): Promise<InviteResult> {
    const { token, outcome } = await this.issueLink(
      target,
      PASSWORD_RESET_TOKEN_TTL_MINUTES * MS_PER_MINUTE,
      { companyId: actor.companyId, id: actor.id },
      true,
    );
    if (outcome.unavailable) {
      return { emailSent: false, unavailable: true };
    }
    if (!outcome.issued) {
      return {
        emailSent: false,
        retryAfterSeconds: Math.max(1, outcome.retryAfterSeconds),
      };
    }
    try {
      const content = passwordResetEmail({
        name: target.name,
        resetUrl: buildResetUrl(this.clientUrl, token),
        expiresInMinutes: PASSWORD_RESET_TOKEN_TTL_MINUTES,
        sentByName: actor.name,
      });
      await this.mail.send({ to: target.email, ...content });
      return { emailSent: true };
    } catch (error) {
      this.logger.error(`[auth:sendResetLink] ${describeMailError(error)}`);
      return { emailSent: false };
    }
  }

  /**
   * One transaction under the per-user lock: the cooldown check, revoking
   * every outstanding link, inserting one new token, and (when `auditBy` is
   * given) the `user.password_reset_link_sent` row. Shared by invites and
   * admin reset links so the rules cannot drift.
   */
  private async issueLink(
    target: InviteTarget,
    ttlMs: number,
    auditBy?: { companyId: string; id: string },
    requireLogin = false,
  ): Promise<{
    token: string;
    outcome: {
      issued: boolean;
      retryAfterSeconds: number;
      unavailable?: boolean;
    };
  }> {
    const now = Date.now();
    const createdAt = new Date(now);
    const { token, hash } = this.tokens.generateRefreshToken();

    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${target.id}))`;
      if (requireLogin) {
        // Re-read under the lock: never issue a token to someone deactivated
        // (or without a password) since the caller's check.
        const current = await tx.user.findFirst({
          where: { id: target.id, companyId: target.companyId },
          select: { isActive: true, passwordSetAt: true },
        });
        if (!current || !current.isActive || current.passwordSetAt === null) {
          return { issued: false, retryAfterSeconds: 0, unavailable: true };
        }
      }
      const recent = await tx.passwordResetToken.findFirst({
        where: {
          userId: target.id,
          companyId: target.companyId,
          createdAt: {
            gt: new Date(
              now - PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS * MS_PER_SECOND,
            ),
          },
        },
        select: { createdAt: true },
        orderBy: { createdAt: 'desc' },
      });
      if (recent) {
        const waitMs =
          recent.createdAt.getTime() +
          PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS * MS_PER_SECOND -
          now;
        return { issued: false, retryAfterSeconds: Math.ceil(waitMs / 1000) };
      }

      await tx.passwordResetToken.updateMany({
        where: {
          userId: target.id,
          companyId: target.companyId,
          usedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: createdAt },
      });
      await tx.passwordResetToken.create({
        data: {
          companyId: target.companyId,
          userId: target.id,
          tokenHash: hash,
          createdAt,
          expiresAt: new Date(now + ttlMs),
        },
        select: { id: true },
      });
      if (auditBy) {
        await this.audit.record(tx, auditBy, [
          { action: 'user.password_reset_link_sent', entityId: target.id },
        ]);
      }
      return { issued: true, retryAfterSeconds: 0 };
    });
    return { token, outcome };
  }
}
