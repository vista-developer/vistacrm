import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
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
import { LINK_SECRET } from './online.tokens';

const MSG_NO_LINK = 'Make a link first';

/** A link found by its token, still active. */
export type ResolvedLink = {
  id: string;
  companyId: string;
  quotationId: string;
  firstOpenedAt: Date | null;
  /** The staff switch: the client may pay online. */
  allowPayment: boolean;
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
        allowPayment: true,
      },
    });
    if (row === null || row.revokedAt !== null) return null;
    return {
      id: row.id,
      companyId: row.companyId,
      quotationId: row.quotationId,
      firstOpenedAt: row.firstOpenedAt,
      allowPayment: row.allowPayment,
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
   * the deal and quotation locks. Returns the link id. `allowPayment`, when
   * given, sets the staff switch (and is audited when it changes).
   */
  async ensureWithin(
    tx: Prisma.TransactionClient,
    actor: Actor,
    quotationId: string,
    allowPayment?: boolean,
  ): Promise<string> {
    const active = await tx.quotationLink.findFirst({
      where: { quotationId, companyId: actor.companyId, revokedAt: null },
      select: { id: true },
    });
    let id: string;
    if (active !== null) {
      id = active.id;
    } else {
      id = await this.insert(
        tx,
        actor,
        quotationId,
        await this.inheritedAllowPayment(tx, actor.companyId, quotationId),
      );
      await this.audit.record(tx, actor, [
        { action: 'quotation.link_created', entityId: quotationId },
      ]);
    }
    if (allowPayment !== undefined) {
      await this.switchWithin(tx, actor, quotationId, allowPayment);
    }
    return id;
  }

  /**
   * The staff switch a new link of this version starts with: the newest link's,
   * revoked ones included, so "payment off" survives turning the link off and
   * on again. A version with no link yet (a new version after a revision)
   * starts at true.
   */
  private async inheritedAllowPayment(
    db: Pick<Prisma.TransactionClient, 'quotationLink'>,
    companyId: string,
    quotationId: string,
  ): Promise<boolean> {
    const newest = await db.quotationLink.findFirst({
      where: { quotationId, companyId },
      orderBy: { createdAt: 'desc' },
      select: { allowPayment: true },
    });
    return newest?.allowPayment ?? true;
  }

  /** What the send dialog's payment switch should start with. */
  defaultAllowPayment(
    companyId: string,
    quotationId: string,
  ): Promise<boolean> {
    return this.inheritedAllowPayment(this.prisma, companyId, quotationId);
  }

  /** The staff switch of a link, read inside the caller's transaction. */
  async allowsPaymentWithin(
    tx: Prisma.TransactionClient,
    linkId: string,
  ): Promise<boolean> {
    const link = await tx.quotationLink.findUnique({
      where: { id: linkId },
      select: { allowPayment: true },
    });
    return link?.allowPayment === true;
  }

  /** Staff: let the client pay online, or not (bank transfer). Needs an active link. */
  async setAllowPayment(
    user: AuthUser,
    quotationId: string,
    allowPayment: boolean,
  ): Promise<void> {
    await this.locked(user, quotationId, async (tx) => {
      const active = await tx.quotationLink.findFirst({
        where: {
          quotationId,
          companyId: user.companyId,
          revokedAt: null,
        },
        select: { id: true },
      });
      if (active === null) throw new ConflictException(MSG_NO_LINK);
      await this.switchWithin(tx, user, quotationId, allowPayment);
    });
    this.logger.log(
      `[quotations:link] actor=${user.id} quotation=${quotationId} allowPayment=${allowPayment}`,
    );
  }

  /** Staff: a new link, and the old one stops working at once. */
  async replace(user: AuthUser, quotationId: string): Promise<void> {
    await this.locked(user, quotationId, async (tx) => {
      // The new link keeps the staff switch: replacing must not turn payment back on.
      const allowPayment = await this.inheritedAllowPayment(
        tx,
        user.companyId,
        quotationId,
      );
      const revoked = await this.revokeActive(tx, user, quotationId);
      await this.insert(tx, user, quotationId, allowPayment);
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
    allowPayment: boolean,
  ): Promise<string> {
    const created = await tx.quotationLink.create({
      data: {
        companyId: actor.companyId,
        quotationId,
        createdById: actor.id,
        allowPayment,
      },
      select: { id: true },
    });
    return created.id;
  }

  /** Writes only a change, so a repeat leaves no audit row. */
  private async switchWithin(
    tx: Prisma.TransactionClient,
    actor: Actor,
    quotationId: string,
    allowPayment: boolean,
  ): Promise<void> {
    const changed = await tx.quotationLink.updateMany({
      where: {
        quotationId,
        companyId: actor.companyId,
        revokedAt: null,
        allowPayment: !allowPayment,
      },
      data: { allowPayment },
    });
    if (changed.count === 0) return;
    await this.audit.record(tx, actor, [
      {
        action: 'quotation.payment_switched',
        entityId: quotationId,
        after: { allowPayment },
      },
    ]);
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
