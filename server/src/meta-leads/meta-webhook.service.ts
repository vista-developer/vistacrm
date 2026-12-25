import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { MetaConfig } from '../common/config/env';
import { describeSafeError } from '../common/errors/describe-error';
import { PrismaService } from '../prisma/prisma.service';
import { MSG_NOT_SET_UP, MetaLeadsService } from './meta-leads.service';
import { META_CONFIG } from './meta-leads.tokens';
import type { MetaDeletionStatus } from './meta-leads.types';
import { parseWebhook } from './meta-webhook.parse';
import {
  isValidVerifyToken,
  isValidWebhookSignature,
  readSignedRequest,
} from './meta-webhook.signature';

const MSG_FORBIDDEN = 'Forbidden';
const MSG_BAD_REQUEST = 'Bad request';
const MSG_NOT_FOUND = 'Not found';
const MSG_STORE_FAILED = 'Failed to store the delivery';
const CHALLENGE = /^[A-Za-z0-9_-]{1,200}$/;
const CODE = /^[A-Za-z0-9]{16}$/;
const CODE_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Meta's public callbacks (plan 28, 5.3 and 5.4). Nothing here has a signed-in
 * person: the signature (or the verify token) is the only door, it is checked
 * before anything is parsed, and no Graph call happens in a request.
 */
@Injectable()
export class MetaWebhookService {
  private readonly logger = new Logger(MetaWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: MetaLeadsService,
    @Inject(META_CONFIG) private readonly config: MetaConfig | null,
  ) {}

  private need(): MetaConfig {
    if (this.config === null) {
      throw new ServiceUnavailableException(MSG_NOT_SET_UP);
    }
    return this.config;
  }

  /** The GET handshake: the challenge back, only for our verify token. */
  verify(query: Record<string, unknown>): string {
    const config = this.need();
    const mode = query['hub.mode'];
    const token = query['hub.verify_token'];
    const challenge = query['hub.challenge'];
    if (
      mode !== 'subscribe' ||
      typeof token !== 'string' ||
      typeof challenge !== 'string' ||
      !CHALLENGE.test(challenge) ||
      !isValidVerifyToken(token, config.webhookVerifyToken)
    ) {
      throw new ForbiddenException(MSG_FORBIDDEN);
    }
    return challenge;
  }

  /**
   * A delivery: signature over the raw bytes first, then a narrow parse, then
   * one insert per lead that does not exist yet. Answers fast; the timer reads
   * the lead from Meta later.
   */
  async receive(
    raw: Buffer | undefined,
    signature: string | undefined,
  ): Promise<void> {
    const config = this.need();
    if (
      raw === undefined ||
      !isValidWebhookSignature(raw, signature, config.appSecret)
    ) {
      throw new ForbiddenException(MSG_FORBIDDEN);
    }
    const parsed = parseWebhook(raw);
    if (!parsed.ok) {
      this.logger.warn('[meta:webhook] unreadable delivery');
      throw new BadRequestException(MSG_BAD_REQUEST);
    }
    let stored = 0;
    let unknown = 0;
    try {
      const pageIds = [...new Set(parsed.changes.map((c) => c.pageId))];
      const pages =
        pageIds.length === 0
          ? []
          : await this.prisma.metaPage.findMany({
              where: {
                metaPageId: { in: pageIds },
                isSelected: true,
                connection: { status: { not: 'DISCONNECTED' } },
              },
              select: { companyId: true, metaPageId: true },
            });
      const companyOf = new Map(pages.map((p) => [p.metaPageId, p.companyId]));
      const rows = parsed.changes.flatMap((change) => {
        const companyId = companyOf.get(change.pageId);
        if (companyId === undefined) {
          unknown += 1;
          return [];
        }
        return [{ companyId, change }];
      });
      const forms =
        rows.length === 0
          ? []
          : await this.prisma.metaLeadForm.findMany({
              where: {
                metaFormId: { in: rows.map((r) => r.change.formId) },
                companyId: { in: [...new Set(rows.map((r) => r.companyId))] },
              },
              select: { id: true, companyId: true, metaFormId: true },
            });
      const formOf = new Map(
        forms.map((f) => [`${f.companyId}:${f.metaFormId}`, f.id]),
      );
      if (rows.length > 0) {
        const result = await this.prisma.metaLeadEvent.createMany({
          data: rows.map(({ companyId, change }) => ({
            companyId,
            leadgenId: change.leadgenId,
            metaPageId: change.pageId,
            metaFormId: change.formId,
            formId: formOf.get(`${companyId}:${change.formId}`) ?? null,
            adId: change.adId,
            adsetId: change.adsetId,
            metaCreatedAt: change.createdAt,
            via: 'WEBHOOK' as const,
          })),
          skipDuplicates: true,
        });
        stored = result.count;
        await this.prisma.metaConnection.updateMany({
          where: {
            companyId: { in: [...new Set(rows.map((r) => r.companyId))] },
          },
          data: { lastWebhookAt: new Date() },
        });
      }
    } catch (error) {
      // 500 so Meta delivers it again.
      this.logger.error(`[meta:webhook] store ${describeSafeError(error)}`);
      throw new InternalServerErrorException(MSG_STORE_FAILED);
    }
    this.logger.log(
      `[meta:webhook] changes=${parsed.changes.length} stored=${stored} duplicate=${parsed.changes.length - unknown - stored} unknown_page=${unknown}`,
    );
  }

  /** Meta's "app removed" callback: the same effect as Disconnect. */
  async deauthorize(signedRequest: string): Promise<void> {
    const config = this.need();
    const userId = readSignedRequest(signedRequest, config.appSecret);
    if (userId === null) throw new BadRequestException(MSG_BAD_REQUEST);
    try {
      const companies = await this.connections.disconnectFacebookUser(
        userId,
        'removed_at_facebook',
      );
      this.logger.log(`[meta:deauthorize] connections=${companies.length}`);
    } catch (error) {
      this.logger.error(`[meta:deauthorize] ${describeSafeError(error)}`);
      throw new InternalServerErrorException(MSG_STORE_FAILED);
    }
  }

  /**
   * Meta's data deletion callback: wipes what we keep about that Facebook person
   * (their id, name and access keys) and answers with a code for the status page.
   * Leads already added are the firm's own records and stay.
   */
  async deleteData(signedRequest: string): Promise<{ code: string }> {
    const config = this.need();
    const userId = readSignedRequest(signedRequest, config.appSecret);
    if (userId === null) throw new BadRequestException(MSG_BAD_REQUEST);
    try {
      const code = this.newCode();
      const row = await this.prisma.metaDataDeletion.create({
        data: { confirmationCode: code, facebookUserId: userId },
        select: { id: true },
      });
      const companies = await this.connections.disconnectFacebookUser(
        userId,
        'data_deletion',
      );
      await this.prisma.metaDataDeletion.update({
        where: { id: row.id },
        data: { companyId: companies[0] ?? null, completedAt: new Date() },
      });
      this.logger.log(`[meta:dataDeletion] connections=${companies.length}`);
      return { code };
    } catch (error) {
      this.logger.error(`[meta:dataDeletion] ${describeSafeError(error)}`);
      throw new InternalServerErrorException(MSG_STORE_FAILED);
    }
  }

  /** The public status page's data for one confirmation code. */
  async deletionStatus(code: string): Promise<MetaDeletionStatus> {
    if (!CODE.test(code)) throw new NotFoundException(MSG_NOT_FOUND);
    try {
      const row = await this.prisma.metaDataDeletion.findUnique({
        where: { confirmationCode: code },
        select: { receivedAt: true, completedAt: true },
      });
      if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
      return {
        receivedAt: row.receivedAt.toISOString(),
        completedAt: row.completedAt?.toISOString() ?? null,
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.logger.error(`[meta:deletionStatus] ${describeSafeError(error)}`);
      throw new InternalServerErrorException(MSG_STORE_FAILED);
    }
  }

  private newCode(): string {
    let code = '';
    for (let i = 0; i < 16; i += 1) {
      code += CODE_ALPHABET.charAt(randomInt(CODE_ALPHABET.length));
    }
    return code;
  }
}
