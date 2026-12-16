import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  INVITE_TOKEN_TTL_HOURS,
  PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS,
} from '../common/constants';
import { describeMailError } from '../common/errors/describe-error';
import { MailService } from '../mail/mail.service';
import { inviteEmail } from '../mail/templates/invite.template';
import { PrismaService } from '../prisma/prisma.service';
import { CLIENT_URL } from './auth.tokens';
import { TokenService } from './token.service';

const MS_PER_SECOND = 1000;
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
    @Inject(CLIENT_URL) private readonly clientUrl: string,
  ) {}

  /**
   * Issues a fresh 72 h set-password link (revoking earlier ones) and emails
   * it. A mail failure is logged and reported as `emailSent: false`.
   */
  async sendInvite(target: InviteTarget): Promise<InviteResult> {
    const now = Date.now();
    const createdAt = new Date(now);
    const { token, hash } = this.tokens.generateRefreshToken();

    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${target.id}))`;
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
          expiresAt: new Date(now + INVITE_TOKEN_TTL_HOURS * MS_PER_HOUR),
        },
        select: { id: true },
      });
      return { issued: true, retryAfterSeconds: 0 };
    });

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
}
