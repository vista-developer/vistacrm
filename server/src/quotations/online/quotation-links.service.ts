import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { CLIENT_URL } from '../../auth/auth.tokens';
import { DEFAULT_TX_OPTIONS } from '../../common/constants';
import { isDeadlock } from '../../common/db-helpers';
import { describeError } from '../../common/errors/describe-error';
import type { AuthUser } from '../../common/types/auth-user';
import { DealsService } from '../../deals/deals.service';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { lockSeriesById } from '../quotation-decision';
import { quotationScope } from '../quotation-rows';
import { assertCanLink } from '../quotation-status';
import {
  QUOTATION_LINK_LABEL,
  makeLinkToken,
  readLinkToken,
} from '../../sales-documents/link-token';
import { LINK_SECRET } from '../../sales-documents/online.tokens';

/** A link found by its token, still active. */
export type ResolvedLink = {
  id: string;
  companyId: string;
  quotationId: string;
  firstOpenedAt: Date | null;
};

type Actor = Pick<AuthUser, 'id' | 'companyId'>;

/**
 * The online links of quotations (plan 19b, 5.1 and 5.4). One active link per
 * version; the token is made from the link id and never stored. Nothing here
 * logs a token or a URL.
 */
@Injectable()
export class QuotationLinksService {
  private readonly logger = new Logger(QuotationLinksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    @Inject(CLIENT_URL) private readonly clientUrl: string,
    @Inject(LINK_SECRET) private readonly secret: string,
  ) {}

  /** `https://app/q#token=...`: the fragment is never sent to a server. */
  urlOf(linkId: string): string {
    return `${this.clientUrl}/q#token=${makeLinkToken(linkId, this.secret, QUOTATION_LINK_LABEL)}`;
  }

  /**
   * The active link of a verified token, or null for a token that fails, a
   * link that was turned off or replaced, or one that never existed. A token
   * that fails checks no database.
   */
  async resolve(token: unknown): Promise<ResolvedLink | null> {
    const id = readLinkToken(token, this.secret, QUOTATION_LINK_LABEL);
    if (id === null) return null;
    const row = await this.prisma.quotationLink.findUnique({
      where: { id },
      select: {
        id: true,
        companyId: true,
        quotationId: true,
        firstOpenedAt: true,
        revokedAt: true,
      },
    });
    if (row === null || row.revokedAt !== null) return null;
    return {
      id: row.id,
      companyId: row.companyId,
      quotationId: row.quotationId,
      firstOpenedAt: row.firstOpenedAt,
    };
  }

  /** Share-locks the link row while it is still active; false when it is gone. */
  async lockActive(
    tx: Prisma.TransactionClient,
    linkId: string,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"::text AS "id" FROM "QuotationLink"
      WHERE "id" = ${linkId}::uuid AND "revokedAt" IS NULL FOR SHARE`;
    return rows.length === 1;
  }

  /** Once: the first time the page is read. Never fails the read. */
  async markOpened(linkId: string): Promise<void> {
    try {
      await this.prisma.quotationLink.updateMany({
        where: { id: linkId, firstOpenedAt: null },
        data: { firstOpenedAt: new Date() },
      });
    } catch (error) {
      this.logger.warn(
        `[quotations:link] could not mark opened link=${linkId}: ${describeError(error)}`,
      );
    }
  }

  /**
   * The active link of a version, made when there is none. The caller holds
   * the deal and quotation locks. Returns the link id.
   */
  async ensureWithin(
    tx: Prisma.TransactionClient,
    actor: Actor,
    quotationId: string,
  ): Promise<string> {
    const active = await tx.quotationLink.findFirst({
      where: { quotationId, companyId: actor.companyId, revokedAt: null },
      select: { id: true },
    });
    let id: string;
    if (active !== null) {
      id = active.id;
    } else {
      id = await this.insert(tx, actor, quotationId);
      await this.audit.record(tx, actor, [
        { action: 'quotation.link_created', entityId: quotationId },
      ]);
    }
    return id;
  }

  /** Staff: a new link, and the old one stops working at once. */
  async replace(user: AuthUser, quotationId: string): Promise<void> {
    await this.locked(user, quotationId, async (tx) => {
      const revoked = await this.revokeActive(tx, user, quotationId);
      await this.insert(tx, user, quotationId);
      await this.audit.record(tx, user, [
        {
          action: revoked
            ? 'quotation.link_replaced'
            : 'quotation.link_created',
          entityId: quotationId,
        },
      ]);
    });
    this.logger.log(
      `[quotations:link] actor=${user.id} quotation=${quotationId} replaced`,
    );
  }

  /** Staff: turn the link off. Safe to repeat. */
  async turnOff(user: AuthUser, quotationId: string): Promise<void> {
    await this.locked(user, quotationId, async (tx) => {
      const revoked = await this.revokeActive(tx, user, quotationId);
      if (!revoked) return;
      await this.audit.record(tx, user, [
        { action: 'quotation.link_turned_off', entityId: quotationId },
      ]);
    });
    this.logger.log(
      `[quotations:link] actor=${user.id} quotation=${quotationId} turned off`,
    );
  }

  private async insert(
    tx: Prisma.TransactionClient,
    actor: Actor,
    quotationId: string,
  ): Promise<string> {
    const created = await tx.quotationLink.create({
      data: {
        companyId: actor.companyId,
        quotationId,
        createdById: actor.id,
      },
      select: { id: true },
    });
    return created.id;
  }

  private async revokeActive(
    tx: Prisma.TransactionClient,
    actor: Actor,
    quotationId: string,
  ): Promise<boolean> {
    const revoked = await tx.quotationLink.updateMany({
      where: { quotationId, companyId: actor.companyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedById: actor.id },
    });
    return revoked.count > 0;
  }

  /** Lock order: deal, quotation rows, then the link rows. One retry after a deadlock. */
  private async locked(
    user: AuthUser,
    quotationId: string,
    work: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<void> {
    const run = (): Promise<void> =>
      this.prisma.$transaction(async (tx) => {
        const { facts } = await lockSeriesById(
          tx,
          this.deals,
          user.companyId,
          quotationId,
          quotationScope(user),
        );
        assertCanLink(facts);
        await work(tx);
      }, DEFAULT_TX_OPTIONS);
    try {
      await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      await run();
    }
  }
}
