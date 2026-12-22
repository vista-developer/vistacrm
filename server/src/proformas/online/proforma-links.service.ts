import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { CLIENT_URL } from '../../auth/auth.tokens';
import { takeOverJob } from '../auto-proforma-takeover';
import { DEFAULT_TX_OPTIONS } from '../../common/constants';
import { isDeadlock } from '../../common/db-helpers';
import { describeError } from '../../common/errors/describe-error';
import type { AuthUser } from '../../common/types/auth-user';
import { DealsService } from '../../deals/deals.service';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  PROFORMA_LINK_LABEL,
  makeLinkToken,
  readLinkToken,
} from '../../sales-documents/link-token';
import { LINK_SECRET } from '../../sales-documents/online.tokens';
import { lockProformaById } from '../proforma-lock';
import type { FullRow } from '../proforma-rows';
import { MSG_CANCELLED, MSG_DEAL_ARCHIVED } from '../proforma-status';

const MSG_NO_LINK = 'Make a link first';
const MSG_NOT_SENT = 'Send the proforma first';

/** A link found by its token, still active. */
export type ResolvedProformaLink = {
  id: string;
  companyId: string;
  proformaId: string;
  firstOpenedAt: Date | null;
  /** The staff switch: the client may pay online. */
  allowPayment: boolean;
};

type Writer = { companyId: string; userId: string | null };

/**
 * The online links of proformas (plan 20, 5.12). One active link per
 * proforma; the token is made from the link id and never stored. A staff write
 * takes the locks of 5.13 (deal, proforma rows, then the link). Nothing here
 * logs a token or a URL.
 */
@Injectable()
export class ProformaLinksService {
  private readonly logger = new Logger(ProformaLinksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    @Inject(CLIENT_URL) private readonly clientUrl: string,
    @Inject(LINK_SECRET) private readonly secret: string,
  ) {}

  /** `https://app/p#token=...`: the fragment is never sent to a server. */
  urlOf(linkId: string): string {
    return `${this.clientUrl}/p#token=${makeLinkToken(linkId, this.secret, PROFORMA_LINK_LABEL)}`;
  }

  /**
   * The active link of a verified token, or null for a token that fails, a
   * link that was turned off or replaced, or one that never existed. A token
   * that fails checks no database.
   */
  async resolve(token: unknown): Promise<ResolvedProformaLink | null> {
    const id = readLinkToken(token, this.secret, PROFORMA_LINK_LABEL);
    if (id === null) return null;
    const row = await this.prisma.proformaLink.findUnique({
      where: { id },
      select: {
        id: true,
        companyId: true,
        proformaId: true,
        firstOpenedAt: true,
        revokedAt: true,
        allowPayment: true,
      },
    });
    if (row === null || row.revokedAt !== null) return null;
    return {
      id: row.id,
      companyId: row.companyId,
      proformaId: row.proformaId,
      firstOpenedAt: row.firstOpenedAt,
      allowPayment: row.allowPayment,
    };
  }

  /** Once: the first time the page is read. Never fails the read. */
  async markOpened(linkId: string): Promise<void> {
    try {
      await this.prisma.proformaLink.updateMany({
        where: { id: linkId, firstOpenedAt: null },
        data: { firstOpenedAt: new Date() },
      });
    } catch (error) {
      this.logger.warn(
        `[proformas:link] could not mark opened link=${linkId}: ${describeError(error)}`,
      );
    }
  }

  /**
   * The active link of a proforma, made when there is none. The caller holds
   * the deal and proforma locks. `allowPayment`, when given, sets the staff
   * switch (audited when it changes). Returns the link id.
   */
  async ensureWithin(
    tx: Prisma.TransactionClient,
    actor: Writer,
    proformaId: string,
    allowPayment?: boolean,
  ): Promise<string> {
    const active = await tx.proformaLink.findFirst({
      where: { proformaId, companyId: actor.companyId, revokedAt: null },
      select: { id: true },
    });
    let id: string;
    if (active !== null) {
      id = active.id;
    } else {
      id = await this.insert(
        tx,
        actor,
        proformaId,
        await this.inheritedAllowPayment(tx, actor.companyId, proformaId),
      );
      await this.audit.record(
        tx,
        { companyId: actor.companyId, id: actor.userId },
        [{ action: 'proforma.link_created', entityId: proformaId }],
      );
    }
    if (allowPayment !== undefined) {
      await this.switchWithin(tx, actor, proformaId, allowPayment);
    }
    return id;
  }

  /**
   * The staff switch a new link starts with: the newest link's, revoked ones
   * included, so "payment off" survives turning the link off and on again.
   * A proforma with no link yet starts at true.
   */
  private async inheritedAllowPayment(
    db: Pick<Prisma.TransactionClient, 'proformaLink'>,
    companyId: string,
    proformaId: string,
  ): Promise<boolean> {
    const newest = await db.proformaLink.findFirst({
      where: { proformaId, companyId },
      orderBy: { createdAt: 'desc' },
      select: { allowPayment: true },
    });
    return newest?.allowPayment ?? true;
  }

  /** What the send dialog's payment switch should start with. */
  defaultAllowPayment(companyId: string, proformaId: string): Promise<boolean> {
    return this.inheritedAllowPayment(this.prisma, companyId, proformaId);
  }

  /** The staff switch of a link, read inside the caller's transaction. */
  async allowsPaymentWithin(
    tx: Prisma.TransactionClient,
    linkId: string,
  ): Promise<boolean> {
    const link = await tx.proformaLink.findUnique({
      where: { id: linkId },
      select: { allowPayment: true },
    });
    return link?.allowPayment === true;
  }

  /** Share-locks the link row while it is still active; false when it is gone. */
  async lockActive(
    tx: Prisma.TransactionClient,
    linkId: string,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"::text AS "id" FROM "ProformaLink"
      WHERE "id" = ${linkId}::uuid AND "revokedAt" IS NULL FOR SHARE`;
    return rows.length === 1;
  }

  /** Staff: a new link, and the old one stops working at once. */
  async replace(user: AuthUser, proformaId: string): Promise<void> {
    await this.locked(user, proformaId, async (tx, actor) => {
      // The new link keeps the staff switch: replacing must not turn payment back on.
      const allowPayment = await this.inheritedAllowPayment(
        tx,
        user.companyId,
        proformaId,
      );
      const revoked = await this.revokeActive(tx, actor, proformaId);
      await this.insert(tx, actor, proformaId, allowPayment);
      await this.audit.record(tx, user, [
        {
          action: revoked ? 'proforma.link_replaced' : 'proforma.link_created',
          entityId: proformaId,
        },
      ]);
    });
    this.logger.log(
      `[proformas:link] actor=${user.id} proforma=${proformaId} replaced`,
    );
  }

  /** Staff: turn the link off. Safe to repeat. */
  async turnOff(user: AuthUser, proformaId: string): Promise<void> {
    await this.locked(user, proformaId, async (tx, actor) => {
      const revoked = await this.revokeActive(tx, actor, proformaId);
      if (!revoked) return;
      await this.audit.record(tx, user, [
        { action: 'proforma.link_turned_off', entityId: proformaId },
      ]);
    });
    this.logger.log(
      `[proformas:link] actor=${user.id} proforma=${proformaId} turned off`,
    );
  }

  /** Staff: let the client pay online, or not (bank transfer). Needs an active link. */
  async setAllowPayment(
    user: AuthUser,
    proformaId: string,
    allowPayment: boolean,
  ): Promise<void> {
    await this.locked(user, proformaId, async (tx, actor) => {
      const active = await tx.proformaLink.findFirst({
        where: { proformaId, companyId: user.companyId, revokedAt: null },
        select: { id: true },
      });
      if (active === null) throw new ConflictException(MSG_NO_LINK);
      await this.switchWithin(tx, actor, proformaId, allowPayment);
    });
    this.logger.log(
      `[proformas:link] actor=${user.id} proforma=${proformaId} allowPayment=${allowPayment}`,
    );
  }

  private async insert(
    tx: Prisma.TransactionClient,
    actor: Writer,
    proformaId: string,
    allowPayment: boolean,
  ): Promise<string> {
    const created = await tx.proformaLink.create({
      data: {
        companyId: actor.companyId,
        proformaId,
        createdById: actor.userId,
        allowPayment,
      },
      select: { id: true },
    });
    return created.id;
  }

  /** Writes only a change, so a repeat leaves no audit row. */
  private async switchWithin(
    tx: Prisma.TransactionClient,
    actor: Writer,
    proformaId: string,
    allowPayment: boolean,
  ): Promise<void> {
    const changed = await tx.proformaLink.updateMany({
      where: {
        proformaId,
        companyId: actor.companyId,
        revokedAt: null,
        allowPayment: !allowPayment,
      },
      data: { allowPayment },
    });
    if (changed.count === 0) return;
    await this.audit.record(
      tx,
      { companyId: actor.companyId, id: actor.userId },
      [
        {
          action: 'proforma.payment_switched',
          entityId: proformaId,
          after: { allowPayment },
        },
      ],
    );
  }

  private async revokeActive(
    tx: Prisma.TransactionClient,
    actor: Writer,
    proformaId: string,
  ): Promise<boolean> {
    if (actor.userId === null) return false;
    const revoked = await tx.proformaLink.updateMany({
      where: { proformaId, companyId: actor.companyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedById: actor.userId },
    });
    return revoked.count > 0;
  }

  /** Staff may change a link while the proforma is SENT and the deal is not archived. */
  private assertLinkable(row: FullRow): void {
    if (row.deal.archivedAt !== null) {
      throw new ConflictException(MSG_DEAL_ARCHIVED);
    }
    if (row.status === 'DRAFT') throw new ConflictException(MSG_NOT_SENT);
    if (row.status === 'CANCELLED') throw new ConflictException(MSG_CANCELLED);
  }

  /** Lock order: deal, proforma rows, then the link rows. One retry after a deadlock. */
  private async locked(
    user: AuthUser,
    proformaId: string,
    work: (tx: Prisma.TransactionClient, actor: Writer) => Promise<void>,
  ): Promise<void> {
    const run = (): Promise<void> =>
      this.prisma.$transaction(async (tx) => {
        const { row } = await lockProformaById(
          tx,
          this.deals,
          user,
          proformaId,
        );
        this.assertLinkable(row);
        // Staff step in: a lease is a 409, a waiting job ends as STAFF. The job's own link goes through `ensureWithin`, not here.
        await takeOverJob(tx, user.companyId, { proformaId }, 'EDIT');
        await work(tx, { companyId: user.companyId, userId: user.id });
      }, DEFAULT_TX_OPTIONS);
    try {
      await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      await run();
    }
  }
}
